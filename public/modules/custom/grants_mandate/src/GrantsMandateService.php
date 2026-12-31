<?php

namespace Drupal\grants_mandate;

use Drupal\Component\Serialization\Json;
use Drupal\Core\Logger\LoggerChannel;
use Drupal\Core\Logger\LoggerChannelFactory;
use Drupal\Core\Logger\LoggerChannelFactoryInterface;
use Drupal\Core\Logger\LoggerChannelInterface;
use Drupal\Core\TempStore\TempStoreException;
use Drupal\Core\Url;
use Drupal\grants_profile\GrantsProfileService;
use Drupal\helfi_helsinki_profiili\HelsinkiProfiiliUserData;
use GuzzleHttp\ClientInterface;
use GuzzleHttp\Exception\GuzzleException;
use Ramsey\Uuid\Uuid;
use Symfony\Component\HttpFoundation\RequestStack;

/**
 * GrantsMandateAuthorize service.
 */
class GrantsMandateService {

  /**
   * Client id.
   *
   * @var string
   */
  protected string $clientId;

  /**
   * Client secret.
   *
   * @var string
   */
  protected string $clientSecret;

  /**
   * ApiKey.
   *
   * @var string
   */
  protected string $apiKey;

  /**
   * Web Api url.
   *
   * @var string
   */
  protected string $webApiUrl;

  /**
   * The HTTP client.
   *
   * @var \GuzzleHttp\ClientInterface
   */
  protected ClientInterface $httpClient;

  /**
   * Logger.
   *
   * @var \Drupal\Core\Logger\LoggerChannelFactory|\Drupal\Core\Logger\LoggerChannelInterface|\Drupal\Core\Logger\LoggerChannel
   */
  protected LoggerChannelFactory|LoggerChannelInterface|LoggerChannel $logger;

  /**
   * Request stack for session access.
   *
   * @var \Symfony\Component\HttpFoundation\RequestStack
   */
  protected RequestStack $requestStack;

  /**
   * Profile data.
   *
   * @var \Drupal\helfi_helsinki_profiili\HelsinkiProfiiliUserData
   */
  protected HelsinkiProfiiliUserData $helsinkiProfiiliUserData;

  /**
   * Access to profile data.
   *
   * @var \Drupal\grants_profile\GrantsProfileService
   */
  protected GrantsProfileService $grantsProfileService;

  /**
   * Construct the service object.
   *
   * @param \Drupal\helfi_helsinki_profiili\HelsinkiProfiiliUserData $helsinkiProfiiliUserData
   *   Access to profile data.
   * @param \GuzzleHttp\ClientInterface $httpClient
   *   Http client.
   * @param \Drupal\Core\Logger\LoggerChannelFactory $loggerFactory
   *   Logger.
   * @param \Symfony\Component\HttpFoundation\RequestStack $requestStack
   *   Request.
   * @param \Drupal\grants_profile\GrantsProfileService $grantsProfileService
   *   Access to grants profile data.
   */
  public function __construct(
    HelsinkiProfiiliUserData $helsinkiProfiiliUserData,
    ClientInterface $httpClient,
    LoggerChannelFactoryInterface $loggerFactory,
    RequestStack $requestStack,
    GrantsProfileService $grantsProfileService,
  ) {
    $this->httpClient = $httpClient;
    $this->logger = $loggerFactory->get('grants_mandate');
    $this->requestStack = $requestStack;
    $this->helsinkiProfiiliUserData = $helsinkiProfiiliUserData;
    $this->grantsProfileService = $grantsProfileService;

    $this->clientId = getenv('DVV_WEBAPI_CLIENT_ID');
    $this->clientSecret = getenv('DVV_WEBAPI_CLIENT_SECRET');
    $this->apiKey = getenv('DVV_WEBAPI_APIKEY');
    $this->webApiUrl = getenv('DVV_WEBAPI_URL');

  }

  /**
   * Generate callback url for user mandates.
   *
   * @param string $mode
   *   Mode used, ypa / hpa / hpalist.
   *
   * @return string
   *   Generated url
   *
   * @throws \Drupal\grants_mandate\GrantsMandateException
   * @throws \Drupal\helfi_helsinki_profiili\TokenExpiredException
   */
  public function getUserMandateRedirectUrl(string $mode): string {
    $userProfile = $this->helsinkiProfiiliUserData->getUserProfileData();

    if ($userProfile == NULL) {
      throw new GrantsMandateException('No profile details found.');
    }

    $personId = $userProfile["myProfile"]["verifiedPersonalInformation"]["nationalIdentificationNumber"];

    if ($personId == NULL) {
      throw new GrantsMandateException('No person details found.');
    }

    $requestId = $this->getRequestId();

    $sessionData = $this->register($mode, $personId, $requestId);

    $callbackUrl = Url::fromRoute('grants_mandate.callback_' . $mode, [], ['absolute' => TRUE]);

    $url = $callbackUrl->toString();

    return $this->webApiUrl . '/oauth/authorize?client_id=' .
      $this->clientId . '&response_type=code&redirect_uri=' .
      $url . '&user=' . $sessionData['userId'];
  }

  /**
   * Exchange session tokens to auth token.
   *
   * @param string $code
   *   Oauth return code.
   * @param string $callbackUri
   *   Url for callback.
   *
   * @throws \Drupal\grants_mandate\GrantsMandateException
   * @throws \GuzzleHttp\Exception\GuzzleException
   */
  public function changeCodeToToken(string $code, string $callbackUri): void {

    $url = $this->webApiUrl . '/oauth/token?code=' . $code .
      '&grant_type=authorization_code&redirect_uri=' . $callbackUri;

    $options = [
      'headers' => [
        'Authorization' => $this->createBasicAuthorizationHeader(),
      ],
    ];

    try {
      $response = $this->httpClient->request(
        'POST',
        $url,
        $options
      );
      // Get existing session details.
      $sessionData = $this->getSessionData();
      // Parse content.
      $content = Json::decode($response->getBody()->getContents());

      if (!is_array($content)) {
        throw new GrantsMandateException('No mandate data received.');
      }

      // Merge session data.
      $sessionData = array_merge($sessionData, $content);
      // Save updated session data.
      $this->setSessionData($sessionData);
    }
    catch (\Exception $e) {
      throw new GrantsMandateException('Token exchange failed, error: ' . $e->getMessage());
    }
  }

  /**
   * Get user roles for given authentication tokens.
   *
   * @return mixed|void
   *   User roles if there was some.
   *
   * @throws \Drupal\grants_mandate\GrantsMandateException
   * @throws \GuzzleHttp\Exception\GuzzleException
   */
  public function getRoles() {
    // Get existing session details.
    $sessionData = $this->getSessionData();

    $resourceUrl = '/service/' . $sessionData['mode'] .
      '/api/organizationRoles/' . $sessionData['sessionId'] .
      '?requestId=' . $sessionData['requestId'];
    $checksumHeaderValue = $this->createxAuthorizationHeader($resourceUrl);

    $options = [
      'headers' => [
        'Authorization' => 'Bearer ' . $sessionData['access_token'],
        'X-AsiointivaltuudetAuthorization' => $checksumHeaderValue,
      ],
    ];

    try {
      $response = $this->httpClient->request(
        'GET',
        $this->webApiUrl . $resourceUrl,
        $options
      );

      // Parse content.
      $content = Json::decode($response->getBody()->getContents());

      return $content;

    }
    catch (\Exception $exception) {
      throw new GrantsMandateException('Role exchange failed');
    }
  }

  /**
   * Get new request id.
   *
   * @return string
   *   Uuid.
   */
  protected function getRequestId(): string {
    return Uuid::uuid4()->toString();
  }

  /**
   * Register user session to mandates WebApi.
   *
   * @param string $mode
   *   Mode to be used: ypa, hpa, hpalist supported.
   * @param string $personId
   *   Personal identification from auth service.
   * @param string $requestId
   *   Id.
   *
   * @throws \Drupal\grants_mandate\GrantsMandateException
   */
  protected function register(string $mode, string $personId, string $requestId): mixed {

    // Registering WEB API session.
    $registerPath = '/service/' . $mode . '/user/register/' . $this->clientId . '/' . $personId . '?requestId=' . $requestId;
    // Adding X-AsiointivaltuudetAuthorization header.
    $checksumHeaderValue = $this->createxAuthorizationHeader($registerPath);

    $regUrl = $this->webApiUrl . $registerPath;

    try {
      $response = $this->httpClient->request(
        'GET',
        $regUrl,
        [
          'headers' => [
            'X-AsiointivaltuudetAuthorization' => $checksumHeaderValue,
          ],
        ]
      );

      $data = Json::decode($response->getBody()->getContents());

      // Save requestId for later usage.
      $data['requestId'] = $requestId;
      $data['mode'] = $mode;

      $this->setSessionData($data);

      return $data;

    }
    catch (TempStoreException | GuzzleException $e) {
      $this->logger->error('Error in user mandates. Error: @error. RequestId: @requestId',
        ['@error' => $e->getMessage(), '@requestId' => $requestId]);
      $this->logger->error('Error in user mandates. Url: @url. RequestId: @requestId',
            ['@url' => $regUrl, '@requestId' => $requestId]);
      throw new GrantsMandateException($e->getMessage());
    }

  }

  /**
   * Create authorisation header from client & path details.
   *
   * @param string $path
   *   Url path for calculating hash.
   *
   * @return string
   *   Authorisation header for requests.
   */
  private function createxAuthorizationHeader(string $path): string {

    $dt = new \DateTime();
    $dt->setTimezone(new \DateTimeZone('Europe/Helsinki'));
    // 'Y-m-d\TH:i:s'
    $timestamp = $dt->format('c');

    // Generate hash from path & timestamp.
    $hash = hash_hmac('sha256', $path . ' ' . $timestamp, $this->clientSecret, TRUE);

    // Return formatted string.
    return $this->clientId . ' ' . $timestamp . ' ' . base64_encode($hash);
  }

  /**
   * Create basic auth string from client details.
   *
   * @return string
   *   Auth header.
   */
  private function createBasicAuthorizationHeader(): string {
    $encoded = base64_encode($this->clientId . ':' . $this->apiKey);
    return 'Basic ' . $encoded;
  }

  /**
   * Save user mandata session data to users' session.
   *
   * @param mixed $data
   *   Save session data for user.
   */
  protected function setSessionData(mixed $data): void {
    $session = $this->requestStack->getCurrentRequest()->getSession();
    $session->set('user_session_data', $data);
  }

  /**
   * Return user session data.
   *
   * @return mixed
   *   Session data if available.
   */
  public function getSessionData(): mixed {
    $session = $this->requestStack->getCurrentRequest()->getSession();
    return !empty($session->get('user_session_data')) ? $session->get('user_session_data') : NULL;
  }

  /**
   * Set Private person role.
   */
  public function setPrivatePersonRole($selectedProfileData = FALSE) {
    if (!$selectedProfileData) {
      $selectedProfileData = [
        'type' => 'private_person',
      ];
    }
    $userData = $this->helsinkiProfiiliUserData->getUserData();

    $selectedProfileData['identifier'] = $userData->sub;
    $selectedProfileData['name'] = $userData->name;
    $selectedProfileData['complete'] = TRUE;
    $this->grantsProfileService->setSelectedRoleData($selectedProfileData);
  }

}

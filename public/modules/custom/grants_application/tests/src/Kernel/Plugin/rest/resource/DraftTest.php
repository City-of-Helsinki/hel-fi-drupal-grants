<?php

declare(strict_types=1);

namespace Drupal\Tests\grants_application\Kernel\Plugin\rest\resource;

use Drupal\Core\DependencyInjection\ContainerBuilder;
use Drupal\Core\DependencyInjection\ServiceModifierInterface;
use Drupal\grants_application\Atv\HelfiAtvService;
use Drupal\grants_application\Avus2Integration;
use Drupal\grants_application\Entity\ApplicationSubmission;
use Drupal\grants_application\Helper;
use Drupal\grants_application\Mapper\JsonMapperService;
use Drupal\grants_application\User\GrantsProfile;
use Drupal\grants_application\User\UserInformationService;
use Drupal\grants_events\EventsService;
use Drupal\grants_handler\ApplicationGetterService;
use Drupal\helfi_atv\AtvDocument;
use Drupal\helfi_helsinki_profiili\DTO\HelsinkiProfiiliUser;
use Drupal\rest\RequestHandler;
use Drupal\Tests\grants_application\Kernel\KernelTestBase;
use Drupal\user\Entity\Role;
use Drupal\user\Entity\User;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RunTestsInSeparateProcesses;
use Psr\EventDispatcher\EventDispatcherInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * @coversDefaultClass \Drupal\grants_application\Plugin\rest\resource\Application
 */
#[Group('grants_application')]
#[RunTestsInSeparateProcesses]
final class DraftTest extends KernelTestBase implements ServiceModifierInterface {

  /**
   * The application number.
   */
  private string $applicationNumber = "KERNELTEST-058-0000001";

  /**
   * The side document id.
   */
  private string $sideDocumentId = 'sidedocu-1111-2222-3333-mentidabcdef';

  /**
   * The atv document.
   */
  private AtvDocument $atvDocument;

  /**
   * The side document.
   */
  private AtvDocument $sideDocument;

  /**
   * The request handler.
   */
  protected RequestHandler $requestHandler;

  /**
   * {@inheritdoc}
   */
  // phpcs:ignore DrupalPractice.Objects.StrictSchemaDisabled.StrictConfigSchema
  protected $strictConfigSchema = FALSE;

  /**
   * {@inheritdoc}
   */
  protected static $modules = [
    'content_translation',
    'externalauth',
    'entity_reference_revisions',
    'grants_application',
    'grants_handler',
    'grants_profile',
    'grants_mandate',
    'grants_metadata',
    'grants_attachments',
    'grants_events',
    'helfi_yjdh',
    'locale',
    'language',
    'block',
    'block_content',
    'path_alias',
    'file',
    'field',
    'diff',
    'helfi_api_base',
    'helfi_atv',
    'helfi_helsinki_profiili',
    'helfi_tunnistamo',
    'node',
    'openid_connect',
    'options',
    'openid_connect_logout_redirect',
    'paragraphs',
    'system',
    'taxonomy',
    'text',
    'text_with_summary',
    'user',
    'webform',
  ];

  /**
   * {@inheritDoc}
   */
  public function alter(ContainerBuilder $container) {
    $userData = json_decode(file_get_contents(__DIR__ . '/../../../../../fixtures/reactForm/commonDatasources.json') ?: '', TRUE) ?? [];
    $userService = $this->createMock(UserInformationService::class);
    $userService->expects($this->any())->method('getApplicantType')->willReturn('registered_community');
    $userService->expects($this->any())->method('getGrantsProfileContent')->willReturn(new GrantsProfile($userData['grants_profile_array']));
    $userService->expects($this->any())->method('getSelectedCompany')->willReturn($userData['company']);
    $userService->expects($this->any())->method('getUserData')->willReturn(HelsinkiProfiiliUser::fromArray($userData['user']));
    $this->container->set(UserInformationService::class, $userService);
  }

  /**
   * {@inheritdoc}
   */
  protected function setUp(): void {
    parent::setUp();
    $this->installEntitySchema('application_submission');
    $this->installSchema('webform', ['webform']);
    $this->installSchema('locale', [
      'locales_source',
      'locales_target',
      'locales_location',
    ]);
    $this->installEntitySchema('webform');
    $this->installEntitySchema('node');
    $this->installEntitySchema('user');
    $this->installEntitySchema('taxonomy_term');
    $this->installEntitySchema('paragraph');
    $this->installEntitySchema('paragraphs_type');
    $this->installEntitySchema('path_alias');
    $this->installEntitySchema('block_content');

    $this->installConfig([
      'user',
      'externalauth',
      'grants_profile',
      'grants_mandate',
      'grants_metadata',
      'grants_attachments',
      'grants_events',
      'grants_handler',
      'helfi_yjdh',
      'locale',
      'language',
      'file',
      'field',
      'helfi_api_base',
      'helfi_atv',
      'helfi_tunnistamo',
      'openid_connect',
      'openid_connect_logout_redirect',
      'paragraphs',
      'system',
      'webform',
    ]);

    // $this->parameterBag = $this->createMock(ParameterBagInterface::class);
    // We have a dependency to anonymous user when checking menu permissions
    // and might run into 'entity:user' context is required error when trying
    // to generate an entity link.
    User::create([
      'name' => '',
      'uid' => 0,
    ])->save();

    // @todo Use correct permission.
    Role::load('anonymous')
      ->grantPermission('restful get application_rest_resource')
      ->grantPermission('restful post application_rest_resource')
      ->grantPermission('restful patch application_rest_resource')
      ->grantPermission('restful get draft_application_rest_resource')
      ->grantPermission('restful post draft_application_rest_resource')
      ->grantPermission('restful patch draft_application_rest_resource')
      ->save();

    $config = $this->config('content_lock.settings')
      ->set('types.application_submission', ['*' => '*'])
      ->set('verbose', TRUE);
    $config->save();
    $this->installSchema('content_lock', 'content_lock');

    $this->installConfig(['rest']);
    $this->container->get('router.builder')->rebuild();

    $this->atvDocument = AtvDocument::create([
      'id' => 'test-id',
      'type' => 'type',
      'status' => [
        'value' => 'DRAFT',
      ],
      'status_histories' => [
        [
          "value" => "DRAFT",
          "status_display_values" => [],
          "timestamp" => "2025-05-09T16:53:26.428591+03:00",
          "activities" => [],
        ],
      ],
      'transaction_id' => '1234567890',
      'business_id' => '7769480-5',
      'tos_function_id' => '12345',
      'tos_record_id' => '54321',
      'draft' => TRUE,
      'human_readable_type' => ['humanType'],
      'metadata' => '{"name": "Name", "value": "Value"}',
      'created_at' => '2024-06-06',
      'updated_at' => '2024-06-07',
      'user_id' => 'userId',
      'locked_after' => '2024-06-08',
      'deletable' => TRUE,
      'delete_after' => '2075-01-01',
      'document_language' => 'fi',
      'content_schema_url' => 'schemaURL',
      'attachments' => [],
    ]);

    $this->atvDocument->setContent(
      [
        'compensation' => [
          'applicantInfoArray' => [],
        ],
        'formUpdate' => FALSE,
        'statusUpdates' => [],
        'events' => [],
        'messages' => [],
      ]
    );

    $this->sideDocument = ATVDocument::create([
      'id' => 'sidedocu-1111-2222-3333-mentidabcdef',
      'status' => [
        'value' => 'DRAFT',
      ],
      'status_histories' => [
        'DRAFT',
      ],
      'transaction_id' => '1234567890',
      'business_id' => '1234567-1',
      'tos_function_id' => '12345',
      'tos_record_id' => '54321',
      'draft' => TRUE,
      'human_readable_type' => ['humanType'],
      'metadata' => '{"name": "Name", "value": "Value"}',
      'content' => [],
      'created_at' => '2024-06-06',
      'updated_at' => '2024-06-07',
      'user_id' => 'userId',
      'locked_after' => '2024-06-08',
      'deletable' => TRUE,
      'delete_after' => '2075-01-01',
      'document_language' => 'fi',
      'content_schema_url' => 'schemaURL',
    ]);

    $applicationGetterService = $this->createMock(ApplicationGetterService::class);
    $applicationGetterService->expects($this->any())->method('getAtvDocument')->willReturn($this->atvDocument);

    $eventService = $this->createMock(EventsService::class);
    $eventService->expects($this->any())->method('logEvent')->withAnyParameters()->willReturn([]);

    $jsonMapperService = $this->createMock(JsonMapperService::class);
    $jsonMapperService->expects($this->any())->method('getSelectedBankFile')->willReturn([]);
    $jsonMapperService->expects($this->any())->method('documentBankFileIsSet')->willReturn(TRUE);
    $jsonMapperService->expects($this->any())->method('handleMapping')->willReturn(
      json_decode(file_get_contents(__DIR__ . '/../../../../../fixtures/reactForm/form58-nofiles-result.json') ?: '', TRUE) ?? []
    );
    $this->container->set(JsonMapperService::class, $jsonMapperService);

    $integration = $this->createMock(Avus2Integration::class);
    $integration->expects($this->any())->method('sendToAvus2');
    $this->container->set(Avus2Integration::class, $integration);

    $eventDispatcher = $this->createMock(EventDispatcherInterface::class);
    $eventDispatcher->expects($this->any())->method('dispatch');
    $this->container->set(EventDispatcherInterface::class, $eventDispatcher);

    $this->container->set('grants_handler.application_getter_service', $applicationGetterService);
    $this->container->set('grants_events.events_service', $eventService);
  }

  /**
   * Test draft side document logic.
   */
  public function testDraftSideDocumentLogic(): void {
    // When we get an atv-document, make sure the side document exists as well.
    $applicationSubmission = ApplicationSubmission::create([
      'id' => 1,
      'uuid' => 'aaaaaaaa-1111-2222-3333-bbbcccdddeee',
      'document_id' => 'bbbbbbbb-4444-5555-6666-fffggghhhiii',
      'sub' => '123345678-abcd-1234-ab12-abcdefgh',
      'business_id' => '7769480-5',
      'draft' => TRUE,
      'langcode' => 'fi',
      'application_type_id' => 58,
      'form_identifier' => 'liikunta_suunnistuskartta_avustu',
      'application_number' => $this->applicationNumber,
      'created' => '1765430954',
      'changed' => '1765430954',
    ]);
    $applicationSubmission->save();

    $helfiAtvService = $this->createMock(HelfiAtvService::class);
    $helfiAtvService->expects($this->any())->method('getDocument')->with($this->applicationNumber)->willReturn($this->atvDocument);
    $helfiAtvService->expects($this->any())->method('getDocumentById')->with($this->sideDocumentId)->willReturn($this->sideDocument);
    $helfiAtvService->expects($this->any())->method('updateExistingDocument')->willReturn($this->atvDocument);
    $helfiAtvService->expects($this->any())->method('updateExistingDocument')->willReturn($this->sideDocument);
    $helfiAtvService->expects($this->once())->method('saveNewDocument')->willReturn($this->sideDocument);
    $this->container->set(HelfiAtvService::class, $helfiAtvService);

    $form_identifier = 'liikunta_suunnistuskartta_avustu';
    $content = json_encode([
      'form_data' => json_decode(file_get_contents(__DIR__ . '/../../../../../fixtures/reactForm/form58-nofiles-formdata.json') ?: '', TRUE) ?? '',
    ]);
    $content = $content ?: NULL;

    $uri = "/applications/$form_identifier/$this->applicationNumber";
    $request = Request::create($uri, "GET", [], [], [], [], $content);
    $request->headers->set('Content-Type', 'application/json');
    $request->headers->set('Accept', 'application/json');

    $http_kernel = $this->container->get('http_kernel');
    $response = $http_kernel->handle($request);

    $this->assertTrue($response instanceof JsonResponse && $response->isSuccessful());
  }

  /**
   * Override the user information service with a custom applicant type/profile.
   */
  private function overrideUserService(string $applicantType, GrantsProfile $profile): void {
    $userData = json_decode(file_get_contents(__DIR__ . '/../../../../../fixtures/reactForm/commonDatasources.json') ?: '', TRUE) ?? [];
    $userService = $this->createMock(UserInformationService::class);
    $userService->expects($this->any())->method('getApplicantType')->willReturn($applicantType);
    $userService->expects($this->any())->method('getGrantsProfileContent')->willReturn($profile);
    $userService->expects($this->any())->method('getSelectedCompany')->willReturn($userData['company']);
    $userService->expects($this->any())->method('getUserData')->willReturn(HelsinkiProfiiliUser::fromArray($userData['user']));
    $this->container->set(UserInformationService::class, $userService);
  }

  /**
   * Dispatch a request to the draft endpoint.
   */
  private function dispatch(string $method): Response {
    $form_identifier = 'liikunta_suunnistuskartta_avustu';
    $uri = "/applications/$form_identifier/$this->applicationNumber";
    $request = Request::create($uri, $method, [], [], [], [], '');
    $request->headers->set('Content-Type', 'application/json');
    $request->headers->set('Accept', 'application/json');

    return $this->container->get('http_kernel')->handle($request);
  }

  /**
   * Applicant type not allowed by the form yields a 403 on GET.
   */
  public function testDraftGetDeniedApplicantType(): void {
    $userData = json_decode(file_get_contents(__DIR__ . '/../../../../../fixtures/reactForm/commonDatasources.json') ?: '', TRUE) ?? [];
    $this->overrideUserService('private_person', new GrantsProfile($userData['grants_profile_array']));

    $response = $this->dispatch('GET');
    $this->assertEquals(403, $response->getStatusCode());
  }

  /**
   * An empty profile redirects to the profile edit page on GET.
   */
  public function testDraftGetEmptyProfileRedirect(): void {
    $this->overrideUserService('registered_community', new GrantsProfile([]));

    $response = $this->dispatch('GET');
    $this->assertEquals(403, $response->getStatusCode());
    $this->assertStringContainsString('redirect_url', $response->getContent() ?: '');
  }

  /**
   * A profile missing addresses or bank accounts redirects on GET.
   */
  public function testDraftGetIncompleteProfileRedirect(): void {
    $this->overrideUserService('registered_community', new GrantsProfile([
      'businessId' => '1234567-1',
      'addresses' => [],
      'bankAccounts' => [],
    ]));

    $response = $this->dispatch('GET');
    $this->assertEquals(403, $response->getStatusCode());
  }

  /**
   * Applicant type not allowed by the form yields a 403 on POST.
   */
  public function testDraftPostDeniedApplicantType(): void {
    $userData = json_decode(file_get_contents(__DIR__ . '/../../../../../fixtures/reactForm/commonDatasources.json') ?: '', TRUE) ?? [];
    $this->overrideUserService('private_person', new GrantsProfile($userData['grants_profile_array']));

    $response = $this->dispatch('POST');
    $this->assertEquals(403, $response->getStatusCode());
  }

  /**
   * Test draft post.
   */
  public function testDraftPost(int $number = 1000): void {
    $helfiAtvService = $this->createMock(HelfiAtvService::class);
    $helfiAtvService->expects($this->any())->method('getDocument')->with($this->applicationNumber)->willReturn($this->atvDocument);
    $helfiAtvService->expects($this->any())->method('getDocumentById')->with($this->sideDocumentId)->willReturn($this->sideDocument);
    $helfiAtvService->expects($this->any())->method('updateExistingDocument')->willReturn($this->atvDocument);
    $helfiAtvService->expects($this->any())->method('updateExistingDocument')->willReturn($this->sideDocument);
    $helfiAtvService->expects($this->any())->method('saveNewDocument')->willReturn($this->atvDocument);
    $helfiAtvService->expects($this->any())->method('saveNewDocument')->willReturn($this->sideDocument);
    $this->container->set(HelfiAtvService::class, $helfiAtvService);

    $env = Helper::getAppEnv();

    $factory = $this->container->get('keyvalue.database');
    $factory->get('application_numbers')->set("58_$env", $number);

    $form_identifier = 'liikunta_suunnistuskartta_avustu';
    $content = json_encode([
      'form_data' => json_decode(file_get_contents(__DIR__ . '/../../../../../fixtures/reactForm/form58-nofiles-formdata.json') ?: '', TRUE) ?? '',
    ]);
    $content = $content ?: NULL;

    $uri = "/applications/$form_identifier/$this->applicationNumber";
    $request = Request::create($uri, "POST", [], [], [], [], $content);
    $request->headers->set('Content-Type', 'application/json');
    $request->headers->set('Accept', 'application/json');

    $http_kernel = $this->container->get('http_kernel');
    $response = $http_kernel->handle($request);

    $responseContent = $response->getContent() ?: '';
    $data = json_decode($responseContent, TRUE);

    $this->assertTrue($response instanceof JsonResponse && $response->isSuccessful());

    $expected = $number + 1;
    $this->assertEquals("$env-058-000$expected", $data['application_number']);
  }

  /**
   * Test the draft post creation if the saved serial number is higher than 0.
   */
  public function testDraftPost2(): void {
    $this->testDraftPost(1200);
  }

  /**
   * Create a draft submission to patch against.
   */
  private function createDraftSubmission(): void {
    ApplicationSubmission::create([
      'id' => 1,
      'uuid' => 'aaaaaaaa-1111-2222-3333-bbbcccdddeee',
      'document_id' => 'bbbbbbbb-4444-5555-6666-fffggghhhiii',
      'sub' => '123345678-abcd-1234-ab12-abcdefgh',
      'business_id' => '7769480-5',
      'draft' => TRUE,
      'langcode' => 'fi',
      'application_type_id' => 58,
      'form_identifier' => 'liikunta_suunnistuskartta_avustu',
      'side_document_id' => $this->sideDocumentId,
      'application_number' => $this->applicationNumber,
      'created' => '1765430954',
      'changed' => '1765430954',
    ])->save();
  }

  /**
   * Build and dispatch a PATCH request to the draft endpoint.
   */
  private function dispatchPatch(): Response {
    $form_identifier = 'liikunta_suunnistuskartta_avustu';
    $content = json_encode([
      'form_data' => json_decode(file_get_contents(__DIR__ . '/../../../../../fixtures/reactForm/form58-nofiles-formdata.json') ?: '', TRUE) ?? '',
    ]) ?: NULL;

    $uri = "/applications/$form_identifier/$this->applicationNumber";
    $request = Request::create($uri, "PATCH", [], [], [], [], $content);
    $request->headers->set('Content-Type', 'application/json');
    $request->headers->set('Accept', 'application/json');

    return $this->container->get('http_kernel')->handle($request);
  }

  /**
   * A successful PATCH saves the draft and returns the side document.
   */
  public function testDraftPatch(): void {
    $this->createDraftSubmission();

    // Capture the content of the documents that get saved during the request.
    $savedContent = [];

    $helfiAtvService = $this->createMock(HelfiAtvService::class);
    $helfiAtvService->expects($this->any())->method('getDocument')->with($this->applicationNumber)->willReturn($this->atvDocument);
    $helfiAtvService->expects($this->any())->method('getDocumentById')->with($this->sideDocumentId)->willReturn($this->sideDocument);
    $helfiAtvService->expects($this->exactly(2))
      ->method('updateExistingDocument')
      ->willReturnCallback(function (AtvDocument $document) use (&$savedContent) {
        $savedContent[$document->getId()] = $document->getContent();
        return $document;
      });
    $this->container->set(HelfiAtvService::class, $helfiAtvService);

    $response = $this->dispatchPatch();

    $this->assertTrue($response instanceof JsonResponse && $response->isSuccessful());
    $this->assertEquals(200, $response->getStatusCode());

    // Both the side document and the application document were saved.
    $this->assertEqualsCanonicalizing([$this->sideDocumentId, 'test-id'], array_keys($savedContent));

    // The side document was saved with the form data from the request.
    $formData = json_decode(file_get_contents(__DIR__ . '/../../../../../fixtures/reactForm/form58-nofiles-formdata.json') ?: '', TRUE);
    $this->assertSame($formData, $savedContent[$this->sideDocumentId]);

    // The response returns the saved side document, carrying the same content.
    $responseData = json_decode($response->getContent() ?: '', TRUE);
    $this->assertSame($formData, $responseData['content']);
  }

  /**
   * A PATCH is denied once the application has been submitted.
   */
  public function testDraftPatchDeniedForSubmittedApplication(): void {
    $this->createDraftSubmission();
    $this->atvDocument->setStatus('RECEIVED');

    $helfiAtvService = $this->createMock(HelfiAtvService::class);
    $helfiAtvService->expects($this->any())->method('getDocument')->with($this->applicationNumber)->willReturn($this->atvDocument);
    $helfiAtvService->expects($this->any())->method('getDocumentById')->with($this->sideDocumentId)->willReturn($this->sideDocument);
    $helfiAtvService->expects($this->never())->method('updateExistingDocument');
    $this->container->set(HelfiAtvService::class, $helfiAtvService);

    $response = $this->dispatchPatch();
    $this->assertEquals(409, $response->getStatusCode());
  }

}

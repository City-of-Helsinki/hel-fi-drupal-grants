<?php

declare(strict_types=1);

namespace Drupal\grants_application\Controller;

use Drupal\Component\Transliteration\TransliterationInterface;
use Drupal\content_lock\ContentLock\ContentLockInterface;
use Drupal\Core\Access\CsrfRequestHeaderAccessCheck;
use Drupal\Core\Access\CsrfTokenGenerator;
use Drupal\Core\Ajax\AjaxResponse;
use Drupal\Core\Ajax\PrependCommand;
use Drupal\Core\Ajax\ReplaceCommand;
use Drupal\Core\Controller\ControllerBase;
use Drupal\Core\DependencyInjection\AutowireTrait;
use Drupal\Core\Render\Renderer;
use Drupal\Core\Session\AccountProxyInterface;
use Drupal\Core\Url;
use Drupal\file\Entity\File;
use Drupal\file\Validation\FileValidatorInterface;
use Drupal\grants_application\ApplicationService;
use Drupal\grants_application\Atv\HelfiAtvService;
use Drupal\grants_application\Avus2DataParser;
use Drupal\grants_application\Entity\ApplicationSubmission;
use Drupal\grants_application\Form\FormSettingsServiceInterface;
use Drupal\grants_attachments\Element\GrantsAttachments;
use Drupal\grants_events\EventsService;
use Drupal\grants_handler\ApplicationGetterService;
use Drupal\grants_handler\ApplicationStatusService;
use Drupal\helfi_atv\AtvDocument;
use Drupal\helfi_atv\AtvDocumentNotFoundException;
use Drupal\helfi_atv\AtvService;
use Drupal\helfi_av\AntivirusException;
use Drupal\helfi_av\AntivirusService;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Controller for application actions.
 */
final class ApplicationController extends ControllerBase {

  use AutowireTrait;

  /**
   * Constructs a new instance.
   */
  public function __construct(
    private readonly AntivirusService $antivirusService,
    private readonly HelfiAtvService $helfiAtvService,
    private readonly CsrfTokenGenerator $csrfTokenGenerator,
    #[Autowire(service: 'grants_handler.application_getter_service')]
    private readonly ApplicationGetterService $applicationGetterService,
    #[Autowire(service: 'helfi_atv.atv_service')]
    private readonly AtvService $atvService,
    private readonly FormSettingsServiceInterface $formSettingsService,
    #[Autowire(service: 'grants_handler.application_status_service')]
    private readonly ApplicationStatusService $applicationStatusService,
    #[Autowire(service: 'grants_events.events_service')]
    private readonly EventsService $eventsService,
    #[Autowire(service: 'Drupal\grants_application\ApplicationService')]
    private readonly ApplicationService $applicationService,
    private readonly ContentLockInterface $contentLock,
    private readonly AccountProxyInterface $accountProxy,
    #[Autowire(service: 'transliteration')]
    private readonly TransliterationInterface $transliteration,
    private readonly Avus2DataParser $avus2DataParser,
    #[Autowire(service: 'Drupal\Core\Render\RendererInterface')]
    private readonly Renderer $renderer,
    private readonly FileValidatorInterface $fileValidator,
  ) {
  }

  /**
   * Return appropriate translation for form title.
   *
   * @param string $application_number
   *   The application number.
   *
   * @return string
   *   The form title
   */
  public function getViewApplicationTitle(string $application_number): string {
    $submission = $this->getApplicationSubmission($application_number);
    if (!$submission) {
      return '';
    }
    try {
      $settings = $this->formSettingsService->getFormSettingsByFormIdentifier($submission->get('form_identifier')->value);
    }
    catch (\Exception $e) {
      return '';
    }
    return $settings->getTranslatedApplicationName($this->languageManager()->getCurrentLanguage()->getId());
  }

  /**
   * Get the form title.
   *
   * @param string $form_identifier
   *   The form identifier.
   *
   * @return string
   *   Returns the form title.
   */
  public function getFormTitle(string $form_identifier): string {
    try {
      $formSettings = $this->formSettingsService->getFormSettingsByFormIdentifier($form_identifier);
    }
    catch (\Exception $e) {
      return '';
    }

    return $formSettings->getTranslatedApplicationName($this->languageManager()->getCurrentLanguage()->getId());
  }

  /**
   * Render the forms react app.
   *
   * @param string $form_identifier
   *   The form identifier.
   * @param string|null $application_number
   *   The application number to use for the form.
   * @param bool $use_draft
   *   Whether to use the draft version of the form.
   * @param bool $use_empty_preview
   *   Whether to use the empty preview version of the form.
   *
   * @return array|\Symfony\Component\HttpFoundation\RedirectResponse
   *   The resulting array
   */
  public function formsApp(
    string $form_identifier,
    ?string $application_number,
    bool $use_draft,
    bool $use_empty_preview = FALSE,
  ): array|RedirectResponse {
    // Grant terms are stored in block.
    $blockStorage = $this->entityTypeManager()->getStorage('block_content');
    $langcode = $this->languageManager()->getCurrentLanguage()->getId();
    $terms_block = $blockStorage->load(1);
    if ($terms_block && $terms_block->hasTranslation($langcode)) {
      $terms_block = $terms_block->getTranslation($langcode);
    }

    $submission = NULL;
    if ($application_number) {
      try {
        $submission = $this->applicationService->getSubmissionEntity($application_number);
      }
      catch (\Exception $e) {
        $this->messenger()->addWarning('We cannot find the application you are trying to open.');
      }
    }

    if (
      $submission &&
      $submission->access('edit', $this->accountProxy->getAccount(), TRUE)->isForbidden()
    ) {
      $this->messenger()->addWarning('We cannot find the application you are trying to open.');
      return new RedirectResponse($this->getRedirectBackUrl()->toString());
    }

    if ($submission && !$submission->isDraft()) {
      try {
        $document = $this->helfiAtvService->getDocument($application_number);

        // If document is submitted and has Avus2-error, open it up.
        if ($this->isStuckInAvus2($document)) {
          // No need to do anything here.
          // This happens when Avus2-json has bad data in it.
          $this->getLogger('grants_application')
            ->error("User opened an application which is stuck: $application_number");
        }
        elseif (!$this->applicationStatusService->isSubmissionEditable(NULL, $document->getStatus())) {
          // @todo Should not use grants handler service to figure out is submission is editable.
          // It works but the implementation should live under this module.
          $this->messenger()
            ->addError($this->t('The application is being processed. The application cannot be edited or submitted.'));

          return new RedirectResponse($this->getRedirectBackUrl($application_number)->toString());
        }
      }
      catch (\Throwable $e) {
        $this->messenger()
          ->addError($this->t('Your request was not fulfilled due to network error.', [], ['context' => 'grants_handler']));

        return new RedirectResponse($this->getRedirectBackUrl($application_number)->toString());
      }
    }

    // When creating new application, check if the application is open.
    $settings = $this->formSettingsService->getFormSettingsByFormIdentifier($form_identifier);
    if (!$submission && !$settings->isApplicationOpen()) {
      $this->messenger()->addMessage($this->t('The application is not currently open'));
      return new RedirectResponse($this->getRedirectBackUrl()->toString());
    }

    // Handle content locking.
    if ($submission && $this->contentLock->isLockable($submission)) {
      $uid = $this->accountProxy->id();
      $lock = $this->contentLock->fetchLock($submission);

      // Lock has different user.
      if ($lock && $lock->uid !== $uid) {
        $msg = $this->contentLock->displayLockOwner($lock, FALSE);
        $this->messenger()->addMessage($msg);
        return new RedirectResponse(Url::fromRoute('grants_oma_asiointi.front')->toString());
      }

      if (!$lock) {
        $this->contentLock->locking($submission, '*', (int) $uid, FALSE);
      }
    }

    // @todo Refactor, return early instead of skipping.
    // When the application doesn't exist yet, we skip all the code
    // and end up here, early return is better.
    // @todo Rename the application number: It is actually form id or
    // application type id, it should be changed on both react side and here.
    return [
      '#theme' => 'forms_app',
      '#attached' => [
        'drupalSettings' => [
          'grants_react_form' => [
            'application_number' => $settings->getFormId(),
            'form_identifier' => $form_identifier,
            'token' => $this->csrfTokenGenerator->get(CsrfRequestHeaderAccessCheck::TOKEN_KEY),
            'list_view_path' => Url::fromRoute('grants_oma_asiointi.applications_list')->toString(),
            'terms' => [
              'body' => $terms_block->get('body')->value ?? '',
              'link_title' => $terms_block->get('field_link_title')->value ?? '',
            ],
            'use_draft' => $use_draft,
            'use_empty_preview' => $use_empty_preview,
            'print_url' => $application_number
              ? Url::fromRoute('helfi_grants.print_view', ['application_number' => $application_number])->toString()
              : NULL,
          ],
        ],
      ],
    ];
  }

  /**
   * Copy an existing application to a new draft.
   *
   * @param string $form_identifier
   *   The application type ID.
   * @param string $original_application_number
   *   The original application number to copy from.
   *
   * @return \Symfony\Component\HttpFoundation\RedirectResponse
   *   The redirect response.
   */
  public function copyApplication(string $form_identifier, string $original_application_number): RedirectResponse {
    try {
      $draft = $this->applicationService->createCopy($form_identifier, $original_application_number);
    }
    catch (\throwable $e) {
      $this->messenger()
        ->addError($this->t('Failed to copy the application. Please try again later.'));

      return new RedirectResponse(
        Url::fromRoute('grants_oma_asiointi.applications_list')->toString()
          );
    }

    return new RedirectResponse(
      Url::fromRoute(
        'helfi_grants.forms_app',
        [
          'form_identifier' => $form_identifier,
          'application_number' => $draft['application_number'],
        ],
        ['absolute' => TRUE],
      )->toString()
    );
  }

  /**
   * A preview page for filled react application.
   *
   * @param string $application_number
   *   The application number.
   *
   * @return array|\Symfony\Component\HttpFoundation\RedirectResponse
   *   Build array or redirect response.
   */
  public function viewApplication(string $application_number): array|RedirectResponse {
    if (!$application_number) {
      throw new NotFoundHttpException();
    }

    try {
      $submission = $this->applicationService->getSubmissionEntity($application_number);
    }
    catch (\Exception) {
      throw new NotFoundHttpException();
    }

    $document = NULL;
    try {
      $document = $this->helfiAtvService->getDocument($application_number);
    }
    catch (\Throwable $e) {
      $this->messenger()
        ->addError($this->t('Your request was not fulfilled due to network error.', [], ['context' => 'grants_handler']));
      return new RedirectResponse($this->getRedirectBackUrl($application_number)->toString());
    }

    $form_identifier = $submission->get('form_identifier')->value;
    $settings = $this->formSettingsService->getFormSettingsByFormIdentifier($submission->get('form_identifier')->value);
    $application_name = $settings->getTranslatedApplicationName($this->languageManager()->getCurrentLanguage()->getId());

    $isEditable = FALSE;
    $documentStatus = $document->getStatus();
    if ($documentStatus === 'SUBMITTED') {
      foreach ($document->getContent()['events'] as $event) {
        if (isset($event['eventType']) && $event['eventType'] === 'INTEGRATION_ERROR_AVUS2') {
          $isEditable = TRUE;
          break;
        }
      }
    }
    elseif (in_array($documentStatus, ['DRAFT', 'RECEIVED', 'PREPARING'])) {
      $isEditable = TRUE;
    }

    // Parse data from the atv-document.
    $attachment_data = $this->avus2DataParser->getSubmittedAttachments($document);
    $submitted = $this->avus2DataParser->getSubmitted($document);
    $history = $this->avus2DataParser->getHistory($document);
    $handlers = $this->avus2DataParser->getHandlers($document);
    $messages = $this->avus2DataParser->getMessages($document);

    $langCode = $this->languageManager()->getCurrentLanguage()->getId();
    $statusStrings = $this->avus2DataParser->getStatusStrings($langCode);
    $statusLocalized = $statusStrings[$document->getStatus()] ?? ucfirst(strtolower($document->getStatus()));

    $lastHandler = array_find(array_reverse($handlers), function ($handler) {
      return !empty($handler);
    });

    $messageForm = NULL;
    if ($isMessageable = $this->isApplicationMessageable($documentStatus)) {
      $messageForm = $this->formBuilder()->getForm('Drupal\grants_handler\Form\MessageForm');
    }

    // @todo Replace the grants handler message form with a better one.
    $build = [
      '#theme' => 'grants_application_view',
      '#print_application_link' => $submission->getPrintApplicationUrl(),
      '#copy_text' => $this->t('Copy application', [], ['context' => 'Grants application: Submitted form']),
      '#submission_id' => $application_number,
      '#application_submit_date' => $submitted,
      '#history' => $history,
      '#attachments' => $attachment_data,
      '#is_editable' => $isEditable,
      '#application_name' => $application_name,
      '#form_identifier' => $form_identifier,
      '#application_handlers' => $handlers,
      '#last_handler' => $lastHandler,
      '#is_copyable' => $settings->canBeCopied(),
      '#status' => $document->getStatus(),
      '#statusLocalized' => $statusLocalized,
      // React has this one named in wrong way.
      // The application number should be application type id.
      '#application_number' => $submission->get('application_type_id')->value,
      '#submissionId' => $application_number,
      '#langcode' => $submission->get('langcode')->value,
      '#applicationID' => $application_number,
      '#applicationNumber' => $application_number,
      '#ownApplicationsLink' => Url::fromRoute('grants_oma_asiointi.front'),
      '#editApplicationLink' => $submission->getEditApplicationLink($application_name)->getUrl(),
      '#submissionObject' => $document,
      '#messages' => $messages,
      '#message_form' => $messageForm,
      '#hideMessageText' => !$isMessageable,
      '#isDraft' => $documentStatus === 'DRAFT',
      '#isResolved' => !$isMessageable && $documentStatus !== 'DRAFT',
      '#attached' => [
        'drupalSettings' => [
          'grants_react_form' => [
            'application_number' => $settings->getFormId(),
            'real_application_number' => $submission->get('application_number')->value,
            'form_identifier' => $form_identifier,
            'token' => $this->csrfTokenGenerator->get(CsrfRequestHeaderAccessCheck::TOKEN_KEY),
            'list_view_path' => Url::fromRoute('grants_oma_asiointi.applications_list')->toString(),
            'terms' => [
              'body' => '',
              'link_title' => '',
            ],
            'use_draft' => TRUE,
            'use_preview' => TRUE,
            'print_url' => $submission->getPrintApplicationUrl()->toString(),
          ],
        ],
      ],
    ];

    return $build;
  }

  /**
   * Upload file handler.
   *
   * @param string $application_number
   *   The application number.
   * @param \Symfony\Component\HttpFoundation\Request $request
   *   The request.
   *
   * @return \Symfony\Component\HttpFoundation\JsonResponse
   *   The response.
   */
  public function uploadFile(string $application_number, Request $request): JsonResponse {
    try {
      $submission = $this->applicationService->getSubmissionEntity($application_number);
    }
    catch (\Exception $e) {
      $this->getLogger('grants_application')
        ->error("Application does not exist in database while uploading a file: $application_number");
      return new JsonResponse(['error' => $this->t('Unable to find the application')], 400);
    }

    try {
      $document = $this->atvService->getDocument($submission->get('document_id')->value);
    }
    catch (\Exception $e) {
      $this->getLogger('grants_application')
        ->error("Application does not exist in database while uploading a file: $application_number");
      return new JsonResponse(['error' => $this->t('Unable to find the application')], 400);
    }

    if (!$this->isAttachmentUploadAllowed($document)) {
      $this->getLogger('grants_application')
        ->warning("Rejected file upload to a non-editable application: $application_number");
      return new JsonResponse(['error' => $this->t('You are not allowed to add attachments to this application any more.')], 403);
    }

    $filenames = $this->avus2DataParser->getUploadedAttachmentsFilenames($document);

    /** @var \Symfony\Component\HttpFoundation\File\UploadedFile|null $file */
    $file = $request->files->get('file');
    if (!$file || !$application_number || !$file->isValid()) {
      $this->getLogger('grants_application')->error("Failed to upload file, application number: $application_number");
      return new JsonResponse(['error' => $this->t('Something went wrong')], 400);
    }

    $file_original_name = $file->getClientOriginalName();
    $file_original_name = $this->transliteration->transliterate($file_original_name);
    $file_original_name = str_replace(' ', '_', $file_original_name);
    if (strlen($file_original_name) >= 100) {
      return new JsonResponse(['error' => $this->t('File name is too long. Please rename the file and try again.')], 400);
    }

    if (in_array($file_original_name, $filenames)) {
      return new JsonResponse(['error' => $this->t('Duplicate file name: Please rename the file')], 400);
    }

    try {
      $this->antivirusService->scan([
        $file_original_name => file_get_contents($file->getRealPath()),
      ]);
    }
    catch (AntivirusException $e) {
      $this->getLogger('grants_application')->error('File upload failed to antivirus check: ' . $e->getMessage());
      return new JsonResponse(
        ['error' => $this->t('File upload failed during antivirus-scan. Please try again in a moment')],
        400
      );
    }

    $file_entity = File::create([
      'filename' => $file_original_name,
      'filesize' => $file->getSize(),
      'status' => 0,
      'uid' => $this->currentUser()->id(),
    ]);
    $file_entity->setFileUri($file->getRealPath());

    // Enforce the same rules as the webform attachment element.
    $violations = $this->fileValidator->validate($file_entity, [
      'FileExtension' => [
        'extensions' => str_replace(',', ' ', GrantsAttachments::DEFAULT_ALLOWED_FILE_TYPES),
      ],
      'FileSizeLimit' => [
        'fileLimit' => GrantsAttachments::MAX_FILE_SIZE_IN_BYTES,
      ],
    ]);

    if ($violations->count() > 0) {
      try {
        $file_entity->delete();
      }
      catch (\Exception $e) {
        $this->getLogger('grants_application')->error('File upload failed to delete: ' . $e->getMessage());
      }
      return new JsonResponse(['error' => strip_tags((string) $violations->get(0)->getMessage())], 400);
    }

    try {
      $result = $this->helfiAtvService->addAttachment(
        $submission->get('document_id')->value,
        $file_original_name,
        $file_entity
      );
    }
    catch (\Exception $e) {
      $this->getLogger('grants_application')->error("Failed to upload file: $file_original_name on application: $application_number");
      return new JsonResponse(['error' => $this->t('Failed to upload the file. Please try again in a moment')], 500);
    }

    if (!$result) {
      return new JsonResponse(status: 500);
    }

    $file_entity->delete();
    $response = [
      'fileName' => $result['filename'],
      'fileId' => $result['id'],
      'href' => $result['href'],
      'size' => $result['size'],
    ];

    // Add an upload event to the ATV-document.
    try {
      $this->eventsService->logEvent(
        $application_number,
        'HANDLER_ATT_OK',
        "Uploaded a file $file_original_name",
        $file_original_name,
      );
    }
    catch (\Exception $e) {
      // The event system is just a construct for manually tracking the state.
      // Afaik, failing to add an event does not affect the program itself,
      // it just helps admin-users to debug by checking the raw data.
      $this->getLogger('grants_application')
        ->error("Failed to log an event for file $file_original_name, application number: $application_number. Error: {$e->getMessage()}");
    }

    return new JsonResponse($response);
  }

  /**
   * Check if the application is stuck in SUBMITTED due to an Avus2 error.
   *
   * Such applications are opened up for editing so the applicant can fix
   * the data and resubmit.
   *
   * @param \Drupal\helfi_atv\AtvDocument $document
   *   The ATV document.
   *
   * @return bool
   *   TRUE if the application has an Avus2 integration error.
   */
  private function isStuckInAvus2(AtvDocument $document): bool {
    if ($document->getStatus() !== 'SUBMITTED') {
      return FALSE;
    }
    foreach ($document->getContent()['events'] ?? [] as $event) {
      if (isset($event['eventType']) && $event['eventType'] === 'INTEGRATION_ERROR_AVUS2') {
        return TRUE;
      }
    }
    return FALSE;
  }

  /**
   * Check if attachments can still be added to the application.
   *
   * @param \Drupal\helfi_atv\AtvDocument $document
   *   The ATV document.
   *
   * @return bool
   *   TRUE if the application is still editable.
   */
  private function isAttachmentUploadAllowed(AtvDocument $document): bool {
    return $this->applicationStatusService->isSubmissionEditable(NULL, $document->getStatus())
      || $this->isStuckInAvus2($document);
  }

  /**
   * Remove a file from ATV-document.
   *
   * The file cannot be removed if the application has already been submitted.
   *
   * @param string $application_number
   *   The application number.
   * @param string $attachmentId
   *   The attachment id.
   *
   * @return \Symfony\Component\HttpFoundation\JsonResponse
   *   The response.
   */
  public function removeFile(string $application_number, string $attachmentId): JsonResponse {
    try {
      $submission = $this->applicationService->getSubmissionEntity($application_number);
    }
    catch (\Exception $e) {
      $this->getLogger('grants_application')
        ->error("Application does not exist in database while uploading a file: $application_number");
      return new JsonResponse(['error' => $this->t('Unable to find the application')], 400);
    }

    if (!$submission->isDraft()) {
      return new JsonResponse(['error' => $this->t('You are not allowed to remove the attachments any more.')], 403);
    }

    try {
      $deleted = $this->atvService->deleteAttachment($application_number, $attachmentId);
    }
    catch (\throwable $e) {
      // If file is no more present, we can just continue.
      if ($e instanceof AtvDocumentNotFoundException) {
        return new JsonResponse([], 200);
      }

      $this->getLogger('grants_application')
        ->error("Failed to delete attachment $attachmentId on application $application_number: {$e->getMessage()}");
      return new JsonResponse(['error' => $this->t('Failed to delete attachment')], 500);
    }

    if (!$deleted) {
      return new JsonResponse(['error' => $this->t('Failed to delete attachment')], 500);
    }

    // Add an upload event to the ATV-document.
    try {
      $this->eventsService->logEvent(
        $application_number,
        'HANDLER_ATT_DELETED',
        "Deleted a file $attachmentId",
        $attachmentId,
      );
    }
    catch (\Exception $e) {
      // Failing to add an event is acceptable situation.
      $this->getLogger('grants_application')
        ->error("Failed to log an event for file id $attachmentId, application number: $application_number. Error: {$e->getMessage()}");
    }

    return new JsonResponse([], 200);
  }

  /**
   * Remove an application.
   */
  public function removeApplication(string $id): JsonResponse {
    // @todo The original implementation and this must be done properly.
    $redirectUrl = Url::fromRoute('grants_oma_asiointi.front')->toString();
    $tOpts = ['context' => 'grants_handler'];

    try {
      $submission = $this->applicationService->getSubmissionEntity($id);
    }
    catch (\Exception  $e) {
      $this->messenger()
        ->addError($this->t('Deleting draft failed. Error has been logged, please contact support.', [], $tOpts));
      $this->getLogger('grants_handler')
        ->error('Error: %error', ['%error' => $e->getMessage()]);
      return new JsonResponse(['redirectUrl' => $redirectUrl]);
    }
    $document = $this->applicationGetterService->getAtvDocument($id);

    if ($submission->get('draft')->value !== "1") {
      if ($document->getStatus() !== 'DRAFT') {
        $this->messenger()
          ->addError($this->t('Only DRAFT status submissions are deletable', [], $tOpts));
        return new JsonResponse(['redirectUrl' => $redirectUrl]);
      }
    }

    // No deleting if the application is locked.
    if ($this->contentLock->isLockable($submission)) {
      $uid = $this->accountProxy->id();
      $lock = $this->contentLock->fetchLock($submission);

      // Lock has different user.
      if ($lock && $lock->uid !== $uid) {
        $msg = $this->contentLock->displayLockOwner($lock, FALSE);
        $this->messenger()->addMessage($msg);
        return new JsonResponse(['redirectUrl' => $redirectUrl]);
      }
    }

    try {
      if ($this->atvService->deleteDocument($document)) {
        $submission->delete();
        $this->messenger()->addStatus($this->t('Draft deleted.', [], $tOpts));
      }
    }
    catch (\Exception $e) {
      $this->messenger()
        ->addError($this->t('Deleting draft failed. Error has been logged, please contact support.', [], $tOpts));
      $this->getLogger('grants_handler')
        ->error('Error: %error', ['%error' => $e->getMessage()]);
    }

    return new JsonResponse(['redirectUrl' => $redirectUrl]);
  }

  /**
   * Physically print the empty/filled application.
   *
   * @param string $application_number
   *   The application number.
   */
  public function printApplication(string $application_number): array {
    try {
      $submission = $this->applicationService->getSubmissionEntity($application_number);
    }
    catch (\Throwable) {
      throw new NotFoundHttpException();
    }

    $form_identifier = $submission->get('form_identifier')->value;
    $settings = $this->formSettingsService->getFormSettingsByFormIdentifier($form_identifier);

    $document = $this->helfiAtvService->getDocument($application_number);
    $statusHistory = $document->getStatusHistory();
    $submitted = array_find($statusHistory, fn($item) => $item['value'] === 'SUBMITTED') ?? FALSE;
    if ($submitted) {
      $submitted = (new \DateTime($submitted['timestamp']))->format('d.m.Y H:i');
    }
    $langCode = $this->languageManager()->getCurrentLanguage()->getId();
    $statusStrings = $this->avus2DataParser->getStatusStrings($langCode);
    $statusLocalized = $statusStrings[$document->getStatus()] ?? ucfirst(strtolower($document->getStatus()));

    return [
      '#theme' => 'grants_application_print',
      '#submission_id' => $application_number,
      '#application_number' => $submission->get('application_type_id')->value,
      '#title' => $settings->getTranslatedApplicationName($langCode),
      '#status' => $statusLocalized,
      '#submitted' => $submitted,
      '#attached' => [
        'drupalSettings' => [
          'grants_react_form' => [
            'application_number' => $settings->getFormId(),
            'real_application_number' => $submission->get('application_number')->value,
            'form_identifier' => $form_identifier,
            'token' => $this->csrfTokenGenerator->get(CsrfRequestHeaderAccessCheck::TOKEN_KEY),
            'list_view_path' => Url::fromRoute('grants_oma_asiointi.applications_list')->toString(),
            'terms' => [
              'body' => '',
              'link_title' => '',
            ],
            'use_draft' => TRUE,
            'use_preview' => TRUE,
            'use_print' => TRUE,
            'print_url' => $submission->getPrintApplicationUrl()->toString(),
          ],
        ],
      ],
    ];
  }

  /**
   * Return empty form data for anonymous preview.
   *
   * @param string $form_identifier
   *   The form identifier.
   *
   * @return \Symfony\Component\HttpFoundation\JsonResponse
   *   The JSON response.
   */
  public function formPreview(string $form_identifier): JsonResponse {
    try {
      $settings = $this->formSettingsService->getFormSettingsByFormIdentifier($form_identifier);
    }
    catch (\Exception $e) {
      return new JsonResponse([], 404);
    }

    $response = [
      'form_data' => [],
      'grants_profile' => [],
      'user_data' => [],
      'status' => 'draft',
      'token' => $this->csrfTokenGenerator->get(CsrfRequestHeaderAccessCheck::TOKEN_KEY),
      'last_changed' => NULL,
    ] + $settings->toArray();

    return new JsonResponse($response);
  }

  /**
   * Allow user marking message as "Read".
   *
   * Copied from original implementation (MessageController::markMessageRead)
   *
   * @param string $application_number
   *   The application number.
   * @param string $message_id
   *   The message id.
   *
   * @return \Drupal\Core\Ajax\AjaxResponse
   *   The ajax response.
   */
  public function markMessageRead(string $application_number, string $message_id): AjaxResponse {
    $ajaxResponse = new AjaxResponse();
    $isError = FALSE;
    $render = [
      '#theme' => 'status_messages',
      '#message_list' => [],
      '#status_headings' => [
        'status' => $this->t('Status message'),
        'error' => $this->t('Error message'),
        'warning' => $this->t('Warning message'),
      ],
    ];
    $dataSelector = "[data-message-id=\"$message_id\"]";
    $renderedHtml = '';

    try {
      $this->applicationService->getSubmissionEntity($application_number);
      $atvDocument = $this->helfiAtvService->getDocument($application_number);
    }
    catch (\Exception $e) {
      $this->getLogger('grants_application')
        ->error("User data fetch error when marking message as read: {$e->getMessage()}");

      $render['#message_list']['error'][] = $this->t('Message marking as read failed.', [], ['context' => 'grants_handler']);
      $renderedHtml = $this->renderer->render($render);
      $prependCommand = new PrependCommand($dataSelector, (string) $renderedHtml);
      $ajaxResponse->addCommand($prependCommand);
      $ajaxResponse->setStatusCode(500);
      return $ajaxResponse;
    }

    $submissionData = $atvDocument->getContent();
    $messageType = 'MESSAGE_READ';
    $thisEvent = array_filter($submissionData['events'], function ($event) use ($message_id, $messageType) {
      if (
        isset($event['eventTarget']) &&
        $event['eventTarget'] == $message_id &&
        $event['eventType'] == $messageType
      ) {
        return TRUE;
      }
      return FALSE;
    });

    if (empty($thisEvent)) {
      try {
        // EventsService::logEvent will send a request.
        $this->eventsService->logEvent(
          $application_number,
          $messageType,
          (string) $this->t('Message marked as read', [], ['context' => 'grants_handler']),
          $message_id
        );

        $message = $this->t('Message marked as read', [], ['context' => 'grants_handler']);
        $this->atvService->clearCache($application_number);
      }
      catch (\Exception $e) {
        $this->getLogger('message_controller')->error('Error: %error', [
          '%error' => $e->getMessage(),
        ]);
        $isError = TRUE;
        $message = $this->t('Message marking as read failed.', [], ['context' => 'grants_handler']);
      }
    }
    else {
      $message = $this->t('Message already read.', [], ['context' => 'grants_handler']);
    }

    if (!$isError) {
      $replaceMessageContainerCommand = new ReplaceCommand(
        $dataSelector . ' .grants-form__submission-messages__new-message',
        ''
      );
      // Mark as read button.
      $replaceButtonCommand = new ReplaceCommand($dataSelector . ' .use-ajax', '');

      $ajaxResponse->addCommand($replaceMessageContainerCommand);
      $ajaxResponse->addCommand($replaceButtonCommand);
    }
    else {
      $ajaxResponse->setStatusCode(500);
    }

    $messageType = $isError ? 'error' : 'status';
    $render['#message_list'][$messageType][] = $message;

    try {
      $renderedHtml = $this->renderer->render($render);
    }
    catch (\Exception $e) {
    }

    $prependCommand = new PrependCommand($dataSelector, (string) $renderedHtml);
    $ajaxResponse->addCommand($prependCommand);

    return $ajaxResponse;
  }

  /**
   * Get the redirect back url.
   *
   * @param string|null $application_number
   *   The application number.
   *
   * @return \Drupal\Core\Url
   *   The redirect url.
   */
  private function getRedirectBackUrl(?string $application_number = ''): Url {
    if ($application_number) {
      return Url::fromRoute('helfi_grants.view_application', ['application_number' => $application_number]);
    }
    return Url::fromRoute('grants_oma_asiointi.front');
  }

  /**
   * Get the application submission entity.
   *
   * @param string|null $application_number
   *   The application number.
   *
   * @return \Drupal\grants_application\Entity\ApplicationSubmission|null
   *   The application submission entity or null if not found.
   */
  private function getApplicationSubmission(?string $application_number): ?ApplicationSubmission {
    if (!$application_number) {
      return NULL;
    }

    /** @var \Drupal\grants_application\Entity\ApplicationSubmission[] $submissions */
    $submissions = $this->entityTypeManager()
      ->getStorage('application_submission')
      ->loadByProperties(['application_number' => $application_number]);

    return $submissions ? reset($submissions) : NULL;
  }

  /**
   * User may send messages for this application.
   *
   * @param string $status
   *   The status.
   *
   * @return bool
   *   User may send messages.
   */
  private function isApplicationMessageable(string $status): bool {
    return in_array($status, ApplicationSubmission::MESSAGEABLE_STATUSES);
  }

}

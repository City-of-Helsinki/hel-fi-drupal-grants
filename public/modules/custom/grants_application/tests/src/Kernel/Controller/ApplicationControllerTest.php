<?php

declare(strict_types=1);

namespace Drupal\Tests\grants_application\Kernel\Controller;

use Drupal\Core\Ajax\AjaxResponse;
use Drupal\Core\DependencyInjection\ContainerBuilder;
use Drupal\Core\DependencyInjection\ServiceModifierInterface;
use Drupal\Core\Form\FormBuilderInterface;
use Drupal\grants_application\ApplicationService;
use Drupal\grants_application\Atv\HelfiAtvService;
use Drupal\grants_application\Controller\ApplicationController;
use Drupal\grants_application\Entity\ApplicationSubmission;
use Drupal\grants_application\Form\FormSettings;
use Drupal\grants_application\Form\FormSettingsServiceInterface;
use Drupal\grants_application\User\GrantsProfile;
use Drupal\grants_application\User\UserInformationService;
use Drupal\grants_attachments\Element\GrantsAttachments;
use Drupal\helfi_helsinki_profiili\DTO\AuthenticationLevel;
use Drupal\helfi_helsinki_profiili\DTO\HelsinkiProfiiliUser;
use Drupal\grants_events\EventsService;
use Drupal\grants_handler\ApplicationGetterService;
use Drupal\helfi_atv\AtvDocument;
use Drupal\helfi_atv\AtvService;
use Drupal\helfi_av\AntivirusService;
use Drupal\Tests\grants_application\Kernel\KernelTestBase;
use Drupal\Tests\grants_application\Trait\AtvDocumentTrait;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RunTestsInSeparateProcesses;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Test the application controller.
 */
#[Group('grants_application')]
#[CoversClass(ApplicationController::class)]
#[RunTestsInSeparateProcesses]
final class ApplicationControllerTest extends KernelTestBase implements ServiceModifierInterface {

  use AtvDocumentTrait;

  /**
   * The application submission.
   *
   * @var \Drupal\grants_application\Entity\ApplicationSubmission
   */
  private ApplicationSubmission $applicationSubmission;

  /**
   * The application number.
   *
   * @var string
   */
  private string $applicationNumber = "KERNELTEST-058-0000001";

  /**
   * The message id.
   *
   * @var string
   */
  private string $messageId = 'aaaaaaaa-1111-2222-3333-bbbbbbbbbbbbb';

  /**
   * The atv document.
   *
   * @var \Drupal\helfi_atv\AtvDocument
   */
  private AtvDocument $atvDocument;

  /**
   * {@inheritdoc}
   */
  protected static $modules = ['helfi_atv'];

  /**
   * {@inheritDoc}
   */
  public function alter(ContainerBuilder $container): void {
    $grantsProfile = new GrantsProfile(['businessId' => 'qwertyui-1234-1234-1234-qweasdzxcrty']);

    $userInformationService = $this->createMock(UserInformationService::class);
    $userInformationService->expects($this->any())->method('getApplicantType')->willReturn('registered_community');
    $userInformationService->method('getGrantsProfileContent')->willReturn($grantsProfile);
    $userInformationService->method('getUserData')->willReturn(new HelsinkiProfiiliUser(sub: 'abcdefg-1234-5678-9012-hijklmnopqro', loa: AuthenticationLevel::Strong, name: 'Test User', given_name: 'Test', family_name: 'User', email: 'test@test.com'));
    $userInformationService->method('getSelectedCompany')->willReturn(
      ['identifier' => 'company-identifier', 'type' => 'registered_community']
    );
    $container->set(UserInformationService::class, $userInformationService);
  }

  /**
   * {@inheritdoc}
   */
  protected function setUp(): void {
    parent::setUp();
    $this->installEntitySchema('application_submission');
    $this->installConfig(['grants_metadata']);

    $config = $this->config('content_lock.settings')
      ->set('types.application_submission', ['*' => '*'])
      ->set('verbose', TRUE);
    $config->save();
    $this->installSchema('content_lock', 'content_lock');

    $request = new Request();
    $request->files->set('file',
       new UploadedFile(
        path: "/app/public/modules/custom/grants_application/tests/fixtures/test-file.txt",
        originalName: 'test-file.txt',
        mimeType: 'text/plain',
        error: \UPLOAD_ERR_OK,
        test: TRUE
      ),
    );

    $this->applicationSubmission = ApplicationSubmission::create([
      'id' => 1,
      'uuid' => 'aaaaaaaa-1111-2222-3333-bbbcccdddeeee',
      'document_id' => 'bbbbbbbb-4444-5555-6666-fffggghhhiiijjj',
      'sub' => 'abcdefg-1234-5678-9012-hijklmnopqro',
      'business_id' => 'qwertyui-1234-1234-1234-qweasdzxcrty',
      'draft' => TRUE,
      'langcode' => 'fi',
      'application_type_id' => 58,
      'form_identifier' => 'liikunta_suunnistuskartta_avustu',
      'application_number' => $this->applicationNumber,
      'created' => '1765430954',
      'changed' => '1765430954',
    ]);
    $this->applicationSubmission->save();

    $this->atvDocument = $this->getAtvDocument($this->applicationNumber);

    $applicationGetterService = $this->createMock(ApplicationGetterService::class);
    $applicationGetterService->expects($this->any())->method('getAtvDocument')->willReturn($this->atvDocument);

    $eventService = $this->createMock(EventsService::class);
    $eventService->expects($this->any())->method('logEvent')->withAnyParameters()->willReturn([]);

    $helfiAtvService = $this->createMock(HelfiAtvService::class);
    $helfiAtvService->expects($this->any())->method('addAttachment')->willReturn([
      'filename' => 'test-file.txt',
      'id' => '9595',
      'href' => 'testhref.example.com/file/9595',
      'size' => '999',
    ]);

    $atvService = $this->createMock(AtvService::class);
    $atvService->expects($this->any())->method('getDocument')->willReturn($this->atvDocument);
    $atvService->expects($this->any())->method('deleteAttachment')->willReturn(TRUE);
    $atvService->expects($this->any())->method('deleteDocument')->willReturn(TRUE);

    $antiVirusService = $this->createMock(AntivirusService::class);
    $antiVirusService->expects($this->any())->method('scan')->willReturn(TRUE);

    $requestStack = $this->createMock(RequestStack::class);
    $requestStack->expects($this->any())
      ->method('getCurrentRequest')
      ->willReturn($request);

    $this->container->set('grants_handler.application_getter_service', $applicationGetterService);
    $this->container->set('grants_events.events_service', $eventService);
    $this->container->set(HelfiAtvService::class, $helfiAtvService);
    $this->container->set('helfi_atv.atv_service', $atvService);
    $this->container->set(AntivirusService::class, $antiVirusService);
    $this->container->set('request_stack', $requestStack);
  }

  /**
   * Test the file upload.
   */
  public function testFileUpload(): void {
    $applicationService = $this->createMock(ApplicationService::class);
    $applicationService->expects($this->any())->method('getSubmissionEntity')->willReturn($this->applicationSubmission);
    $this->container->set(ApplicationService::class, $applicationService);

    $controller = ApplicationController::create($this->container);
    $request = $this->container->get('request_stack')->getCurrentRequest();

    $response = $controller->uploadFile($this->applicationNumber, $request);
    $responseData = json_decode($response->getContent() ?: '{}', TRUE);
    $this->assertArrayNotHasKey('error', $responseData);
    $this->assertArrayHasKey('href', $responseData);
    $this->assertEquals('testhref.example.com/file/9595', $responseData['href']);
  }

  /**
   * Builds a request with an uploaded file.
   *
   * @param string $originalName
   *   The client-side file name.
   * @param string $contents
   *   The file contents.
   *
   * @return \Symfony\Component\HttpFoundation\Request
   *   The request.
   */
  private function createUploadRequest(string $originalName, string $contents = 'test'): Request {
    $path = (string) tempnam(sys_get_temp_dir(), 'upload');
    file_put_contents($path, $contents);

    $request = new Request();
    $request->files->set('file', new UploadedFile(
      path: $path,
      originalName: $originalName,
      error: \UPLOAD_ERR_OK,
      test: TRUE,
    ));
    return $request;
  }

  /**
   * Gets a controller where the user owns the test application.
   *
   * @return \Drupal\grants_application\Controller\ApplicationController
   *   The controller.
   */
  private function getUploadController(): ApplicationController {
    $applicationService = $this->createMock(ApplicationService::class);
    $applicationService->method('getSubmissionEntity')->willReturn($this->applicationSubmission);
    $this->container->set(ApplicationService::class, $applicationService);
    return ApplicationController::create($this->container);
  }

  /**
   * Fails the test if a file is sent to ATV.
   */
  private function expectNoAttachmentUpload(): void {
    $helfiAtvService = $this->createMock(HelfiAtvService::class);
    $helfiAtvService->expects($this->never())->method('addAttachment');
    $this->container->set(HelfiAtvService::class, $helfiAtvService);
  }

  /**
   * Test that disallowed file types are rejected.
   */
  public function testFileUploadRejectsDisallowedExtension(): void {
    $this->expectNoAttachmentUpload();

    $response = $this->getUploadController()
      ->uploadFile($this->applicationNumber, $this->createUploadRequest('evil.html'));

    $this->assertEquals(400, $response->getStatusCode());
    $this->assertArrayHasKey('error', json_decode((string) $response->getContent(), TRUE));
  }

  /**
   * Test that files over the size limit are rejected.
   */
  public function testFileUploadRejectsTooLargeFile(): void {
    $this->expectNoAttachmentUpload();

    $contents = str_repeat('a', GrantsAttachments::MAX_FILE_SIZE_IN_BYTES + 1);
    $response = $this->getUploadController()
      ->uploadFile($this->applicationNumber, $this->createUploadRequest('large.pdf', $contents));

    $this->assertEquals(400, $response->getStatusCode());
    $this->assertArrayHasKey('error', json_decode((string) $response->getContent(), TRUE));
  }

  /**
   * Test that files cannot be added to applications under processing.
   */
  public function testFileUploadRejectsNonEditableApplication(): void {
    $this->atvDocument->setStatus('PROCESSING');

    $this->expectNoAttachmentUpload();

    $response = $this->getUploadController()
      ->uploadFile($this->applicationNumber, $this->createUploadRequest('test-file.txt'));

    $this->assertEquals(403, $response->getStatusCode());
  }

  /**
   * Test file remove.
   */
  public function testFileDelete(): void {
    $applicationService = $this->createMock(ApplicationService::class);
    $applicationService->expects($this->any())->method('getSubmissionEntity')->willReturn($this->applicationSubmission);
    $this->container->set(ApplicationService::class, $applicationService);

    $controller = ApplicationController::create($this->container);
    $response = $controller->removeFile($this->applicationNumber, '9595');

    $errors = $this->container->get('messenger')->messagesByType('error');
    $this->assertCount(0, $errors);
    $this->assertTrue($response->getStatusCode() === 200);
  }

  /**
   * Test application removal.
   */
  public function testRemoveApplication(): void {
    $applicationService = $this->createMock(ApplicationService::class);
    $applicationService->expects($this->any())->method('getSubmissionEntity')->willReturn($this->applicationSubmission);
    $this->container->set(ApplicationService::class, $applicationService);

    $controller = ApplicationController::create($this->container);
    $controller->removeApplication($this->applicationNumber);

    $errors = $this->container->get('messenger')->messagesByType('error');
    $this->assertCount(0, $errors);
  }

  /**
   * Test application print route throws when user info service fails.
   */
  public function testPrintApplication(): void {
    $userInformationService = $this->createMock(UserInformationService::class);
    $userInformationService->method('getUserData')->willThrowException(new \Exception());
    $this->container->set(UserInformationService::class, $userInformationService);

    $this->expectException(NotFoundHttpException::class);
    $controller = ApplicationController::create($this->container);
    $controller->printApplication($this->applicationNumber);
  }

  /**
   * Test print route throws when no matching submission is found.
   */
  public function testPrintApplicationNoSubmissionThrowsNotFound(): void {
    $grantsProfile = new GrantsProfile(['businessId' => 'no-match']);
    $userInformationService = $this->createMock(UserInformationService::class);
    $userInformationService->method('getUserData')->willReturn(new HelsinkiProfiiliUser(sub: 'no-match-sub', loa: AuthenticationLevel::Strong, name: 'Test User', given_name: 'Test', family_name: 'User', email: 'test@test.com'));
    $userInformationService->method('getGrantsProfileContent')->willReturn($grantsProfile);
    $this->container->set(UserInformationService::class, $userInformationService);

    $this->expectException(NotFoundHttpException::class);
    $controller = ApplicationController::create($this->container);
    $controller->printApplication($this->applicationNumber);
  }

  /**
   * Test print route returns render array on happy path.
   */
  public function testPrintApplicationReturnsRenderArray(): void {
    $formSettings = new FormSettings(
      ['title' => 'Test Grant', 'application_type_id' => 58],
      [],
      [],
      [],
    );
    $formSettingsService = $this->createMock(FormSettingsServiceInterface::class);
    $formSettingsService->method('getFormSettingsByFormIdentifier')->willReturn($formSettings);
    $this->container->set(FormSettingsServiceInterface::class, $formSettingsService);

    $document = AtvDocument::create([
      'id' => 'print-doc-id',
      'type' => 'type',
      'status' => 'SUBMITTED',
      'status_histories' => [
        ['value' => 'SUBMITTED', 'timestamp' => '2024-06-01T10:00:00'],
      ],
      'transaction_id' => '1234567890',
      'business_id' => '1234567-1',
      'tos_function_id' => '12345',
      'tos_record_id' => '54321',
      'draft' => FALSE,
      'human_readable_type' => ['humanType'],
      'metadata' => '{}',
      'content' => '{}',
      'created_at' => '2024-06-06',
      'updated_at' => '2024-06-07',
      'user_id' => 'userId',
      'locked_after' => '2024-06-08',
      'deletable' => TRUE,
      'delete_after' => '2075-01-01',
      'document_language' => 'fi',
      'content_schema_url' => 'schemaURL',
    ]);
    $helfiAtvService = $this->createMock(HelfiAtvService::class);
    $helfiAtvService->method('getDocument')->willReturn($document);
    $this->container->set(HelfiAtvService::class, $helfiAtvService);

    $controller = ApplicationController::create($this->container);
    $result = $controller->printApplication($this->applicationNumber);

    $this->assertSame('grants_application_print', $result['#theme']);
    $this->assertSame($this->applicationNumber, $result['#submission_id']);
    $this->assertSame('Test Grant', $result['#title']);
    $this->assertNotEmpty($result['#status']);
    $this->assertSame('01.06.2024 10:00', $result['#submitted']);
    $this->assertTrue($result['#attached']['drupalSettings']['grants_react_form']['use_print']);
    $this->assertTrue($result['#attached']['drupalSettings']['grants_react_form']['use_preview']);
  }

  /**
   * Test form preview view.
   */
  public function testFormPreview(): void {
    $controller = ApplicationController::create($this->container);
    $response = $controller->formPreview($this->applicationNumber);
    $this->assertEquals(404, $response->getStatusCode());
    $this->assertEquals([], json_decode($response->getContent() ?: '{}', TRUE));
  }

  /**
   * Test updating a message as "read".
   */
  public function testUpdateMessageAsRead(): void {
    $grantsProfile = new GrantsProfile(['businessId' => 'no-match']);
    $userInformationService = $this->createMock(UserInformationService::class);
    $userInformationService->method('getUserData')->willReturn(new HelsinkiProfiiliUser(sub: 'abcdefg-1234-5678-9012-hijklmnopqro', loa: AuthenticationLevel::Strong, name: 'Test User', given_name: 'Test', family_name: 'User', email: 'test@test.com'));
    $userInformationService->method('getGrantsProfileContent')->willReturn($grantsProfile);
    $this->container->set(UserInformationService::class, $userInformationService);

    $helfiAtvService = $this->createMock(HelfiAtvService::class);
    $helfiAtvService->method('getDocument')->willReturn($this->atvDocument);
    $this->container->set(HelfiAtvService::class, $helfiAtvService);

    $eventsService = $this->createMock(EventsService::class);
    $eventsService->method('logEvent')->willReturn([]);
    $this->container->set(EventsService::class, $eventsService);

    $applicationService = $this->createMock(ApplicationService::class);
    $applicationService->expects($this->any())->method('getSubmissionEntity')->willReturn($this->applicationSubmission);
    $this->container->set(ApplicationService::class, $applicationService);

    $controller = ApplicationController::create($this->container);
    $response = $controller->markMessageRead($this->applicationNumber, $this->messageId);
    $this->assertInstanceOf(AjaxResponse::class, $response);
    $this->assertEquals(200, $response->getStatusCode());
  }

  /**
   * Test that a missing application number gives not found.
   */
  public function testViewApplicationEmptyApplicationNumberThrowsNotFound(): void {
    $this->expectException(NotFoundHttpException::class);
    $this->getViewController()->viewApplication('');
  }

  /**
   * Test editability and the message form for each status.
   */
  #[DataProvider('viewApplicationStatusProvider')]
  public function testViewApplicationStatus(string $status, bool $isEditable, bool $isMessageable): void {
    $this->atvDocument->setStatus($status);
    $build = $this->getViewController($isMessageable)->viewApplication($this->applicationNumber);

    assert(is_array($build));
    $this->assertSame($isEditable, $build['#is_editable']);
    if ($isMessageable) {
      $this->assertNotNull($build['#message_form']);
    }
    else {
      $this->assertNull($build['#message_form']);
    }
  }

  /**
   * Test the render array of the view page.
   */
  public function testViewApplicationReturnsRenderArray(): void {
    $this->atvDocument->setStatus('RECEIVED');
    $build = $this->getViewController(TRUE)->viewApplication($this->applicationNumber);

    $this->assertIsArray($build);
    $this->assertSame('grants_application_view', $build['#theme']);
    $this->assertSame($this->applicationNumber, $build['#submission_id']);
    $this->assertSame($this->applicationNumber, $build['#applicationNumber']);
    $this->assertSame('Test Grant', $build['#application_name']);
    $this->assertSame('liikunta_suunnistuskartta_avustu', $build['#form_identifier']);
    $this->assertSame('RECEIVED', $build['#status']);
    $this->assertSame($this->atvDocument, $build['#submissionObject']);
    $this->assertTrue($build['#is_copyable']);
    $this->assertCount(2, $build['#messages']);
    $this->assertSame(['#markup' => 'message-form'], $build['#message_form']);
    $this->assertStringEndsWith('/application/' . $this->applicationNumber . '/print', $build['#print_application_link']->toString());

    $settings = $build['#attached']['drupalSettings']['grants_react_form'];
    $this->assertSame(58, $settings['application_number']);
    $this->assertSame($this->applicationNumber, $settings['real_application_number']);
    $this->assertSame('liikunta_suunnistuskartta_avustu', $settings['form_identifier']);
    $this->assertNotEmpty($settings['token']);
    $this->assertTrue($settings['use_draft']);
    $this->assertTrue($settings['use_preview']);
  }

  /**
   * Test that a closed form cannot be copied from the view page.
   */
  public function testViewApplicationNotCopyable(): void {
    $build = $this->getViewController(NULL, ['disable_copy' => TRUE])
      ->viewApplication($this->applicationNumber);
    assert(is_array($build));
    $this->assertFalse($build['#is_copyable']);
  }

  /**
   * Test copying an application.
   */
  public function testCopyApplicationRedirectsToNewDraft(): void {
    $applicationService = $this->createMock(ApplicationService::class);
    $applicationService->expects($this->once())
      ->method('createCopy')
      ->with('liikunta_suunnistuskartta_avustu', $this->applicationNumber)
      ->willReturn(['application_number' => 'KERNELTEST-058-0000002']);
    $this->container->set(ApplicationService::class, $applicationService);

    $response = ApplicationController::create($this->container)
      ->copyApplication('liikunta_suunnistuskartta_avustu', $this->applicationNumber);

    $this->assertInstanceOf(RedirectResponse::class, $response);
    $this->assertStringEndsWith(
      '/application/new/liikunta_suunnistuskartta_avustu/KERNELTEST-058-0000002',
      $response->getTargetUrl(),
    );
    $this->assertCount(0, $this->container->get('messenger')->messagesByType('error'));
  }

  /**
   * Create the controller.
   *
   * @param bool|null $expectMessageForm
   *   Message form should be rendered.
   * @param array<mixed> $formSettingsOverrides
   *   Form settings to override.
   *
   * @return \Drupal\grants_application\Controller\ApplicationController
   *   The controller.
   */
  private function getViewController(?bool $expectMessageForm = NULL, array $formSettingsOverrides = []): ApplicationController {
    $applicationService = $this->createMock(ApplicationService::class);
    $applicationService->method('getSubmissionEntity')->willReturn($this->applicationSubmission);
    $this->container->set(ApplicationService::class, $applicationService);

    $helfiAtvService = $this->createMock(HelfiAtvService::class);
    $helfiAtvService->method('getDocument')->willReturn($this->atvDocument);
    $this->container->set(HelfiAtvService::class, $helfiAtvService);

    $formSettingsService = $this->createMock(FormSettingsServiceInterface::class);
    $formSettingsService->method('getFormSettingsByFormIdentifier')
      ->willReturn($this->getTestFormSettings($formSettingsOverrides));
    $this->container->set(FormSettingsServiceInterface::class, $formSettingsService);

    if ($expectMessageForm !== NULL) {
      $formBuilder = $this->createMock(FormBuilderInterface::class);
      $formBuilder->expects($expectMessageForm ? $this->once() : $this->never())
        ->method('getForm')
        ->with('Drupal\grants_handler\Form\MessageForm')
        ->willReturn(['#markup' => 'message-form']);
      $this->container->set('form_builder', $formBuilder);
    }

    return ApplicationController::create($this->container);
  }

  /**
   * Data provider for the status tests.
   *
   * @return array<mixed>
   *   Status, is the application editable, is it messageable.
   */
  public static function viewApplicationStatusProvider(): array {
    return [
      'draft' => ['DRAFT', TRUE, FALSE],
      'submitted' => ['SUBMITTED', FALSE, TRUE],
      'received' => ['RECEIVED', TRUE, TRUE],
      'preparing' => ['PREPARING', TRUE, TRUE],
      'pending' => ['PENDING', FALSE, TRUE],
      'processing' => ['PROCESSING', FALSE, TRUE],
      'resolved' => ['RESOLVED', FALSE, FALSE],
      'ready' => ['READY', FALSE, FALSE],
      'done' => ['DONE', FALSE, FALSE],
      'closed' => ['CLOSED', FALSE, FALSE],
      'cancelled' => ['CANCELLED', FALSE, FALSE],
      'canceled' => ['CANCELED', FALSE, FALSE],
      'deleted' => ['DELETED', FALSE, FALSE],
    ];
  }

  /**
   * Form settings for the application.
   *
   * @param array<mixed> $overrides
   *   Settings to override.
   *
   * @return \Drupal\grants_application\Form\FormSettings
   *   The form settings.
   */
  private function getTestFormSettings(array $overrides = []): FormSettings {
    return new FormSettings(
      $overrides + [
        'title' => 'Test Grant',
        'application_type_id' => 58,
        'form_identifier' => 'liikunta_suunnistuskartta_avustu',
        'disable_copy' => FALSE,
        'continuous' => TRUE,
      ],
      [],
      [],
      [],
    );
  }

}

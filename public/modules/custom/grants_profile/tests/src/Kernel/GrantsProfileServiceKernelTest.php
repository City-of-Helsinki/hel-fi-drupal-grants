<?php

declare(strict_types=1);

namespace Drupal\Tests\grants_profile\Kernel;

use Drupal\grants_profile\GrantsProfileService;
use Drupal\helfi_atv\AtvDocument;
use Drupal\helfi_atv\AtvService;
use Drupal\KernelTests\KernelTestBase;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RunTestsInSeparateProcesses;

/**
 * Test profile document loading.
 */
#[CoversClass(GrantsProfileService::class)]
#[Group('grants_profile')]
#[RunTestsInSeparateProcesses]
final class GrantsProfileServiceKernelTest extends KernelTestBase {

  /**
   * The business id.
   */
  private const string BUSINESS_ID = '1234567-1';

  /**
   * {@inheritdoc}
   */
  protected static $modules = [
    'diff',
    'externalauth',
    'file',
    'grants_profile',
    'helfi_api_base',
    'helfi_atv',
    'helfi_helsinki_profiili',
    'helfi_yjdh',
    'openid_connect',
    'system',
    'user',
  ];

  /**
   * Test multiple profile documents, filled is returned.
   */
  public function testFilledProfileIsReturned(): void {
    $this->mockAtvRequest([
      $this->profileDocument('empty-newest', '2026-12-10T10:00:00+02:00', FALSE),
      $this->profileDocument('filled', '2026-01-10T10:00:00+02:00', TRUE),
      $this->profileDocument('empty-oldest', '2025-06-10T10:00:00+02:00', FALSE),
    ]);

    $profile = $this->getProfile();

    $this->assertNotNull($profile);
    $this->assertSame('filled', $profile->getId());
    $this->assertSame('Test Community ry', $profile->getContent()['companyName']);
    $this->assertCount(1, $profile->getAttachments());
  }

  /**
   * Test multiple filled documents, return the one with latest update.
   */
  public function testNewestFilledProfileIsReturned(): void {
    $this->mockAtvRequest([
      $this->profileDocument('filled-older', '2025-03-01T10:00:00+02:00', TRUE),
      $this->profileDocument('empty', '2026-12-10T10:00:00+02:00', FALSE),
      $this->profileDocument('filled-newer', '2026-05-01T10:00:00+02:00', TRUE),
    ]);

    $profile = $this->getProfile();

    $this->assertNotNull($profile);
    $this->assertSame('filled-newer', $profile->getId());
  }

  /**
   * Multiple empty profiles. First empty is returned.
   */
  public function testFirstProfileIsReturnedWhenNoneAreFilled(): void {
    $this->mockAtvRequest([
      $this->profileDocument('empty-first', '2025-03-01T10:00:00+02:00', FALSE),
      $this->profileDocument('empty-second', '2026-12-10T10:00:00+02:00', FALSE),
    ]);

    $this->assertSame('empty-first', $this->getProfile()->getId());
  }

  /**
   * Test one profile found, one returned.
   */
  public function testSingleProfileIsReturned(): void {
    $this->mockAtvRequest([
      $this->profileDocument('only', '2025-03-01T10:00:00+02:00', FALSE),
    ]);

    $this->assertSame('only', $this->getProfile()->getId());
  }

  /**
   * Test no profile.
   */
  public function testNoProfileFound(): void {
    $this->mockAtvRequest([]);

    $this->assertNull($this->getProfile());
  }

  /**
   * Get the profile document.
   *
   * @param string $id
   *   The document id.
   * @param string $updatedAt
   *   The updated_at timestamp.
   * @param bool $filled
   *   Whether the profile has data and attachments.
   *
   * @return array<mixed>
   *   The document in ATV's JSON format.
   */
  private function profileDocument(string $id, string $updatedAt, bool $filled): array {
    $content = [];
    $attachments = [];

    if ($filled) {
      $content = [
        'companyName' => 'Test Community ry',
        'businessId' => self::BUSINESS_ID,
        'addresses' => [
          ['street' => 'Testikatu 1', 'postCode' => '00100', 'city' => 'Helsinki'],
        ],
        'bankAccounts' => [
          ['bankAccount' => 'FI2112345600000785', 'confirmationFile' => "bank-$id.pdf"],
        ],
      ];
      $attachments = [
        [
          'id' => 1,
          'filename' => "bank-$id.pdf",
          'href' => "https://127.0.0.1/v1/documents/$id/attachments/1/",
          'size' => 1024,
        ],
      ];
    }

    return [
      'id' => $id,
      'type' => 'grants_profile',
      'transaction_id' => "profile-$id",
      'business_id' => self::BUSINESS_ID,
      'content' => json_encode($content),
      'attachments' => $attachments,
      'created_at' => '2025-01-01T10:00:00+02:00',
      'updated_at' => $updatedAt,
    ];
  }

  /**
   * Mocks the ATV search to return the given documents.
   *
   * @param array<mixed> $documents
   *   Documents in ATV's JSON format.
   */
  private function mockAtvRequest(array $documents): void {
    $atvService = $this->createMock(AtvService::class);
    $atvService->expects($this->once())
      ->method('searchDocuments')
      ->with(
        $this->callback(fn (array $params) => $params['type'] === 'grants_profile'
          && $params['business_id'] === self::BUSINESS_ID),
        TRUE,
      )
      ->willReturn(array_map(
        fn (array $document) => AtvDocument::create($document),
        $documents,
      ));

    $this->container->set('helfi_atv.atv_service', $atvService);
  }

  /**
   * Fetches the test community's grants profile.
   *
   * @return \Drupal\helfi_atv\AtvDocument|null
   *   The selected profile.
   */
  private function getProfile(): ?AtvDocument {
    return $this->container->get('grants_profile.service')->getGrantsProfile([
      'type' => 'registered_community',
      'identifier' => self::BUSINESS_ID,
    ], TRUE);
  }

}

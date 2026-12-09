<?php

declare(strict_types=1);

namespace Drupal\Tests\grants_application\Unit;

use Drupal\Tests\UnitTestCase;
use Drupal\grants_application\Drush\Commands\DebugMappingsCommands;
use Drush\Commands\DrushCommands;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;

/**
 * @covers \Drupal\grants_application\Drush\Commands\DebugMappingsCommands
 *
 * @group grants_application
 */
final class DebugMappingsCommandsTest extends UnitTestCase {

  /**
   * The environment the command sees, restored after every test.
   */
  private string|false $originalEnv;

  /**
   * Collects the command's output.
   */
  private BufferedOutput $output;

  /**
   * A temporary mapping file with a single multiselect field.
   */
  private string $mapping;

  /**
   * {@inheritdoc}
   */
  protected function setUp(): void {
    parent::setUp();
    $this->originalEnv = getenv('APP_ENV');
    putenv('APP_ENV=LOCAL');
    $this->output = new BufferedOutput();

    $this->mapping = tempnam(sys_get_temp_dir(), 'mapping');
    file_put_contents($this->mapping, json_encode([
      'compensation.customQuestionsInfo.customQuestionsArray.0' => [
        'datasource' => 'form_data',
        'source' => 'step.section.sports',
        'mapping_type' => 'multiselect',
        'data' => [
          'swimming' => ['ID' => 'uinti', 'label' => 'Uinti', 'value' => '', 'valueType' => 'string'],
        ],
      ],
    ]));
  }

  /**
   * {@inheritdoc}
   */
  protected function tearDown(): void {
    unlink($this->mapping);
    putenv($this->originalEnv === FALSE ? 'APP_ENV' : 'APP_ENV=' . $this->originalEnv);
    parent::tearDown();
  }

  /**
   * Runs the command and returns the exit code.
   *
   * @param string $mapping
   *   Path to the mapping file.
   * @param string $data
   *   The form data as JSON.
   * @param string|null $only
   *   The --only option.
   *
   * @return int
   *   The exit code.
   */
  private function runCommand(string $mapping, string $data = '{}', ?string $only = NULL): int {
    $command = new DebugMappingsCommands();
    $command->setInput(new ArrayInput([]));
    $command->setOutput($this->output);
    return $command->debugMappings($mapping, $data, ['only' => $only]);
  }

  /**
   * Tests the mapped document, optionally narrowed with --only.
   */
  public function testMapsFormData(): void {
    $data = '{"step":{"section":{"sports":["swimming"]}}}';

    $this->assertSame(DrushCommands::EXIT_SUCCESS, $this->runCommand($this->mapping, $data, 'compensation.customQuestionsInfo.customQuestionsArray.0'));
    $this->assertSame(
      ['ID' => 'uinti', 'label' => 'Uinti', 'value' => 'Kyllä', 'valueType' => 'string'],
      json_decode($this->output->fetch(), TRUE),
    );

    $this->assertSame(DrushCommands::EXIT_SUCCESS, $this->runCommand($this->mapping, $data));
    $this->assertArrayHasKey('compensation', json_decode($this->output->fetch(), TRUE));
  }

  /**
   * Tests that a path missing from the document is a note, not an error.
   */
  public function testOnlyMissingPath(): void {
    $this->assertSame(DrushCommands::EXIT_SUCCESS, $this->runCommand($this->mapping, '{}', 'compensation.customQuestionsInfo'));
    $this->assertStringContainsString('Nothing at compensation.customQuestionsInfo', $this->output->fetch());
  }

  /**
   * Tests the error cases.
   */
  public function testErrors(): void {
    $this->assertSame(DrushCommands::EXIT_FAILURE, $this->runCommand('/nonexistent/mapping.json'));
    $this->assertStringContainsString('Mapping file not found', $this->output->fetch());

    $this->assertSame(DrushCommands::EXIT_FAILURE, $this->runCommand($this->mapping, '{bad'));
    $this->assertStringContainsString('Invalid JSON', $this->output->fetch());

    putenv('APP_ENV=production');
    $this->assertSame(DrushCommands::EXIT_FAILURE, $this->runCommand($this->mapping));
    $this->assertStringContainsString('should not be run in production', $this->output->fetch());
  }

}

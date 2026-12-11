<?php

declare(strict_types=1);

namespace Drupal\grants_form_builder\Controller;

use Drupal\Core\Controller\ControllerBase;
use Drupal\Core\Extension\ModuleExtensionList;
use Drupal\Core\Language\LanguageInterface;
use Drupal\grants_form_builder\Entity\FormSpecification;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RedirectResponse;

/**
 * Reference data, preview, copying and export for form specifications.
 */
final class FormBuilderController extends ControllerBase {

  /**
   * Fixtures that provide the standard pages and sections.
   *
   * The builder copies standard sections from these forms, so the preview and
   * the exported fixtures use the same definitions as existing forms.
   */
  private const REFERENCE_FORMS = [
    'grant_info' => ['yleisavustushakemus', 'grant_info_step'],
    'budget' => ['ruokaaputoim', 'budget_step'],
    'attachments' => ['ruokaaputoim', 'attachments_step'],
  ];

  public function __construct(
    #[Autowire(service: 'extension.list.module')]
    private readonly ModuleExtensionList $moduleList,
  ) {}

  /**
   * Shows the saved form as applicants will see it.
   *
   * The page uses the front-end theme, so the preview has the same styles as
   * the real application forms. The pages come from the fixtures generated
   * when the specification was last saved.
   *
   * @return array<string, mixed>
   *   Render array.
   */
  public function view(FormSpecification $form_specification): array {
    $fixtures = $form_specification->getData()['generated']['fixtures'] ?? [];
    // Schema and uiSchema as objects, so empty objects stay objects.
    $objects = $form_specification->getDataObject()?->generated->fixtures ?? NULL;
    $translations = array_replace_recursive(
      $this->standardTranslations(),
      $fixtures['translation']['translations'] ?? [],
    );

    return [
      '#markup' => '<div id="grants-form-builder-preview"></div>',
      '#attached' => [
        'library' => ['hdbt_subtheme/form-builder'],
        'drupalSettings' => [
          'grants_form_builder_preview' => [
            'name' => [
              'fi' => $form_specification->label(),
              'sv' => $form_specification->get('name_sv')->value,
              'en' => $form_specification->get('name_en')->value,
            ],
            'schema' => $objects->schema ?? NULL,
            'uiSchema' => $objects->uiSchema ?? NULL,
            'translations' => $translations ?: new \stdClass(),
            'applicant_types' => $form_specification->getListValues('applicant_types'),
          ],
          // The preview reuses forms-app widgets, which read these settings.
          'grants_react_form' => [
            'use_empty_preview' => FALSE,
            'use_preview' => FALSE,
            'token' => '',
            // Without this, forms-app writes the application number into the
            // page URL, which breaks reloading the preview.
            'real_application_number' => 'preview',
          ],
        ],
      ],
      '#cache' => ['max-age' => 0],
    ];
  }

  /**
   * Reference data: standard sections, translations and option lists.
   */
  public function reference(): JsonResponse {
    $fixtures = $this->moduleList->getPath('grants_application') . '/fixtures';
    $standard = [];

    foreach (self::REFERENCE_FORMS as $name => [$form, $step]) {
      $schema = $this->readJson("$fixtures/$form/schema.json");
      $uiSchema = $this->readJson("$fixtures/$form/uiSchema.json");
      $standard[$name] = [
        'step' => $step,
        'form' => $form,
        'schema' => $schema['definitions'][$step] ?? [],
        'definitions' => array_diff_key($schema['definitions'] ?? [], $schema['properties'] ?? []),
        'uiSchema' => $uiSchema[$step] ?? [],
      ];
    }

    $config = $this->readJson($this->moduleList->getPath('grants_application') . '/form_configuration/form_configuration.json');

    return new JsonResponse([
      'standard' => $standard,
      'translations' => $this->standardTranslations(),
      'subvention_types' => $this->labels($config['subvention_types'] ?? []),
      'applicant_types' => $this->labels($config['applicant_types'] ?? []),
      'industries' => array_keys($config['application_industries'] ?? []),
      'target_groups' => $this->targetGroups(),
    ]);
  }

  /**
   * Creates a draft copy of a specification and opens it for editing.
   */
  public function copy(FormSpecification $form_specification): RedirectResponse {
    $copy = $form_specification->createDuplicate();
    assert($copy instanceof FormSpecification);
    $copy->set('label', (string) $this->t('Copy of @label', ['@label' => $form_specification->label()]));
    $copy->set('application_type_id', NULL);
    $copy->set('spec_status', FormSpecification::STATUS_DRAFT);
    $copy->setOwnerId((int) $this->currentUser()->id());
    $copy->save();

    $this->messenger()->addStatus($this->t('Created a copy of %label. The copy does not have a form ID.', [
      '%label' => $form_specification->label(),
    ]));
    return new RedirectResponse($copy->toUrl('edit-form')->toString());
  }

  /**
   * Downloads a specification as JSON.
   *
   * Contains the basic information, the generated fixtures, a list of fields
   * with suggested Avustus2 ids and a draft of the Avustus2 mapping, so the
   * export can be combined with the Avustus2 example JSON.
   */
  public function export(FormSpecification $form_specification): JsonResponse {
    $entity = $form_specification;
    // Objects keep empty JSON objects ({}) as objects in the export.
    $data = $entity->getDataObject();
    $owner = $entity->getOwner();
    $text = fn (string $field): ?string => $entity->get($field)->value ?: NULL;

    $export = [
      'export_version' => 2,
      'id' => (int) $entity->id(),
      'name' => ['fi' => $entity->label(), 'sv' => $text('name_sv'), 'en' => $text('name_en')],
      'application_type_id' => $text('application_type_id'),
      'industry' => $entity->getIndustry(),
      'status' => $entity->get('spec_status')->value,
      'orderer' => ['name' => $text('orderer_name'), 'email' => $text('orderer_email')],
      'created_by' => $owner?->getDisplayName(),
      'created' => date('c', (int) $entity->get('created')->value),
      'changed' => date('c', (int) $entity->get('changed')->value),
      'basic' => [
        'description' => $text('description'),
        'target_group' => $entity->get('application_target_group')->target_id ? (int) $entity->get('application_target_group')->target_id : NULL,
        'applicant_types' => $entity->getListValues('applicant_types'),
        'subvention_types' => $entity->getListValues('application_subvention_type'),
        'subvention_notes' => $text('subvention_notes'),
        'acting_years' => $text('acting_years'),
        'application_period' => $text('application_period'),
        'continuous' => (bool) $entity->get('application_continuous')->value,
        'disable_copy' => (bool) $entity->get('disable_copying')->value,
        'avus2_base' => $text('avus2_base'),
        'tpr_service_channel' => $text('tpr_service_channel'),
        'errand_service' => $text('errand_service'),
        'avus2_only' => $text('avus2_only'),
        'conditions' => $text('conditions'),
      ],
    ] + (array) ($data->generated ?? []) + ['specification' => $data->specification ?? []];

    $response = new JsonResponse($export);
    $response->setEncodingOptions(JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $name = $text('application_type_id') ? 'ID' . preg_replace('/\D/', '', (string) $text('application_type_id')) : (string) $entity->label();
    $filename = trim((string) preg_replace('/[^a-z0-9_-]+/', '_', strtolower($name)), '_') ?: 'lomakemaarittely';
    $response->headers->set('Content-Disposition', sprintf('attachment; filename="%s_%d.json"', $filename, $entity->id()));
    return $response;
  }

  /**
   * Shared translations and the translations of the reference forms.
   *
   * @return array<string, mixed>
   *   Translations keyed by translation key.
   */
  private function standardTranslations(): array {
    $fixtures = $this->moduleList->getPath('grants_application') . '/fixtures';
    $translations = $this->readJson("$fixtures/defaultTranslations.json")['translations'] ?? [];
    foreach (array_unique(array_column(self::REFERENCE_FORMS, 0)) as $form) {
      $formTranslations = $this->readJson("$fixtures/$form/translation.json")['translations'] ?? [];
      $translations = array_replace_recursive($translations, $formTranslations);
    }
    return $translations;
  }

  /**
   * Published target group terms.
   *
   * @return array<int, array{id: int, label: string}>
   *   Terms with id and label.
   */
  private function targetGroups(): array {
    $storage = $this->entityTypeManager()->getStorage('taxonomy_term');
    $ids = $storage->getQuery()
      ->accessCheck(TRUE)
      ->condition('vid', 'target_group')
      ->condition('status', 1)
      ->sort('name')
      ->execute();

    $groups = [];
    foreach ($storage->loadMultiple($ids) as $term) {
      $groups[] = ['id' => (int) $term->id(), 'label' => (string) $term->label()];
    }
    return $groups;
  }

  /**
   * Turns form_configuration entries into id/label pairs.
   *
   * @param array<string|int, array<string, mixed>> $items
   *   Entries keyed by id.
   *
   * @return array<int, array<string, mixed>>
   *   Options.
   */
  private function labels(array $items): array {
    $result = [];
    foreach ($items as $id => $item) {
      $labels = $item['labels'] ?? [];
      $label = $labels['fi'] ?? $labels[LanguageInterface::LANGCODE_NOT_SPECIFIED] ?? (string) $id;
      $result[] = ['id' => (string) $id, 'label' => $label, 'labels' => $labels];
    }
    return $result;
  }

  /**
   * Reads a JSON file.
   *
   * @return array<mixed>
   *   The decoded JSON, or an empty array.
   */
  private function readJson(string $path): array {
    $content = is_readable($path) ? file_get_contents($path) : FALSE;
    $data = $content !== FALSE ? json_decode($content, TRUE) : NULL;
    return is_array($data) ? $data : [];
  }

}

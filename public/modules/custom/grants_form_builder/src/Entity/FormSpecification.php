<?php

declare(strict_types=1);

namespace Drupal\grants_form_builder\Entity;

use Drupal\Core\Entity\Attribute\ContentEntityType;
use Drupal\Core\Entity\ContentEntityBase;
use Drupal\Core\Entity\ContentEntityDeleteForm;
use Drupal\Core\Entity\EntityTypeInterface;
use Drupal\Core\Field\BaseFieldDefinition;
use Drupal\Core\Field\FieldStorageDefinitionInterface;
use Drupal\Core\StringTranslation\TranslatableMarkup;
use Drupal\grants_form_builder\Access\FormSpecificationAccessControlHandler;
use Drupal\grants_form_builder\Form\FormSpecificationForm;
use Drupal\grants_form_builder\FormSpecificationListBuilder;
use Drupal\user\EntityOwnerInterface;
use Drupal\user\EntityOwnerTrait;
use Drupal\views\EntityViewsData;

/**
 * A form specification made with the form builder.
 *
 * Basic information is stored in base fields and edited with a regular entity
 * form. The pages built with the React builder are stored as JSON in the data
 * field, together with the fixtures generated from them.
 */
#[ContentEntityType(
  id: 'form_specification',
  label: new TranslatableMarkup('Form specification'),
  label_collection: new TranslatableMarkup('Form specifications'),
  label_singular: new TranslatableMarkup('form specification'),
  label_plural: new TranslatableMarkup('form specifications'),
  entity_keys: [
    'id' => 'id',
    'uuid' => 'uuid',
    'label' => 'label',
    'owner' => 'uid',
  ],
  handlers: [
    'access' => FormSpecificationAccessControlHandler::class,
    'list_builder' => FormSpecificationListBuilder::class,
    'views_data' => EntityViewsData::class,
    'form' => [
      'default' => FormSpecificationForm::class,
      'add' => FormSpecificationForm::class,
      'edit' => FormSpecificationForm::class,
      'delete' => ContentEntityDeleteForm::class,
    ],
  ],
  links: [
    'canonical' => '/form-specifications/{form_specification}',
    'add-form' => '/admin/tools/form-specifications/add',
    'edit-form' => '/admin/tools/form-specifications/{form_specification}/edit',
    'delete-form' => '/admin/tools/form-specifications/{form_specification}/delete',
    'collection' => '/admin/tools/form-specifications',
  ],
  admin_permission: 'edit any grants form specification',
  base_table: 'form_specification',
  label_count: [
    'singular' => '@count form specification',
    'plural' => '@count form specifications',
  ],
)]
final class FormSpecification extends ContentEntityBase implements EntityOwnerInterface {

  use EntityOwnerTrait;

  public const STATUS_DRAFT = 'draft';
  public const STATUS_READY = 'ready';

  /**
   * {@inheritdoc}
   */
  public static function baseFieldDefinitions(EntityTypeInterface $entity_type): array {
    $fields = parent::baseFieldDefinitions($entity_type);
    $fields += static::ownerBaseFieldDefinitions($entity_type);

    $weight = 0;

    $fields['label'] = static::text(new TranslatableMarkup('Form name in Finnish'), $weight++)
      ->setRequired(TRUE)
      ->setDescription(new TranslatableMarkup('The name is shown at the top of the application.'));
    $fields['name_sv'] = static::text(new TranslatableMarkup('Form name in Swedish'), $weight++);
    $fields['name_en'] = static::text(new TranslatableMarkup('Form name in English'), $weight++);

    $fields['application_type_id'] = static::text(new TranslatableMarkup('Form ID'), $weight++)
      ->setSetting('max_length', 32)
      ->setDescription(new TranslatableMarkup('For example 80 (ID80). Leave empty if the form does not have an ID yet.'));

    $fields['application_industry'] = BaseFieldDefinition::create('list_string')
      ->setLabel(new TranslatableMarkup('Industry'))
      ->setRequired(TRUE)
      ->setSetting('allowed_values_function', 'grants_form_builder_industry_allowed_values')
      ->setDisplayOptions('form', ['type' => 'options_select', 'weight' => $weight++])
      ->setDisplayConfigurable('form', TRUE)
      ->setDisplayConfigurable('view', TRUE);

    $fields['spec_status'] = BaseFieldDefinition::create('list_string')
      ->setLabel(new TranslatableMarkup('Status'))
      ->setRequired(TRUE)
      ->setDefaultValue(self::STATUS_DRAFT)
      ->setSetting('allowed_values_function', 'grants_form_builder_status_allowed_values')
      ->setDescription(new TranslatableMarkup('A specification marked ready can no longer be edited by the orderer.'))
      ->setDisplayOptions('form', ['type' => 'options_buttons', 'weight' => $weight++])
      ->setDisplayConfigurable('form', TRUE)
      ->setDisplayConfigurable('view', TRUE);

    $fields['orderer_name'] = static::text(new TranslatableMarkup('Orderer name'), $weight++);
    $fields['orderer_email'] = BaseFieldDefinition::create('email')
      ->setLabel(new TranslatableMarkup('Orderer email'))
      ->setDisplayOptions('form', ['type' => 'email_default', 'weight' => $weight++])
      ->setDisplayConfigurable('form', TRUE)
      ->setDisplayConfigurable('view', TRUE);

    $fields['description'] = static::longText(new TranslatableMarkup('Description'), $weight++)
      ->setDescription(new TranslatableMarkup('Deadline, processing time and other information about the form.'));

    $fields['application_target_group'] = BaseFieldDefinition::create('entity_reference')
      ->setLabel(new TranslatableMarkup('Target group'))
      ->setSetting('target_type', 'taxonomy_term')
      ->setSetting('handler', 'default')
      ->setSetting('handler_settings', ['target_bundles' => ['target_group' => 'target_group']])
      ->setDisplayOptions('form', ['type' => 'options_select', 'weight' => $weight++])
      ->setDisplayConfigurable('form', TRUE)
      ->setDisplayConfigurable('view', TRUE);

    $fields['applicant_types'] = static::options(
      new TranslatableMarkup('Applicant types'),
      'grants_application_applicant_types_allowed_values',
      $weight++,
    );

    $fields['application_subvention_type'] = static::options(
      new TranslatableMarkup('Subvention types'),
      'grants_application_application_subvention_types_allowed_values',
      $weight++,
    );
    $fields['subvention_notes'] = static::longText(new TranslatableMarkup('Notes on subvention types'), $weight++)
      ->setDescription(new TranslatableMarkup('For example whether several types can be applied for at the same time, limits for the amounts, or a type missing from the list in three languages.'));

    $fields['acting_years'] = static::text(new TranslatableMarkup('Acting years'), $weight++)
      ->setDescription(new TranslatableMarkup('For example "Current and next year". Leave empty if not needed.'));
    $fields['application_period'] = static::text(new TranslatableMarkup('Application period'), $weight++);

    $fields['application_continuous'] = static::checkbox(new TranslatableMarkup('Continuous application'), $weight++);
    $fields['disable_copying'] = static::checkbox(new TranslatableMarkup('Disable copying the application'), $weight++);

    $fields['avus2_base'] = static::text(new TranslatableMarkup('Avustus2 base form'), $weight++)
      ->setDescription(new TranslatableMarkup('The existing form used as the base in Avustus2, for example ID70.'));
    $fields['tpr_service_channel'] = static::text(new TranslatableMarkup('TPR service channel'), $weight++);
    $fields['errand_service'] = static::text(new TranslatableMarkup('Errand service'), $weight++);

    $fields['avus2_only'] = static::longText(new TranslatableMarkup('Fields only in Avustus2'), $weight++);
    $fields['conditions'] = static::longText(new TranslatableMarkup('Conditions'), $weight++)
      ->setDescription(new TranslatableMarkup('Conditional elements by number, for example: 3.1.2 is shown when 3.1.1 = A.'));

    $fields['data'] = BaseFieldDefinition::create('string_long')
      ->setLabel(new TranslatableMarkup('Builder data'))
      ->setDescription(new TranslatableMarkup('Pages built with the form builder and the fixtures generated from them, as JSON.'));

    $fields['created'] = BaseFieldDefinition::create('created')
      ->setLabel(new TranslatableMarkup('Created'))
      ->setDisplayConfigurable('view', TRUE);

    $fields['changed'] = BaseFieldDefinition::create('changed')
      ->setLabel(new TranslatableMarkup('Changed'))
      ->setDisplayConfigurable('view', TRUE);

    return $fields;
  }

  /**
   * Gets the decoded builder data.
   *
   * @return array<string, mixed>
   *   The data.
   */
  public function getData(): array {
    $value = $this->get('data')->value;
    if (!$value) {
      return [];
    }
    $data = json_decode($value, TRUE);
    return is_array($data) ? $data : [];
  }

  /**
   * Gets the builder data with JSON objects kept as objects.
   *
   * Decoding to arrays turns empty objects such as "ui:options": {} into
   * empty lists, which breaks the exported fixtures.
   */
  public function getDataObject(): ?\stdClass {
    $value = $this->get('data')->value;
    $data = $value ? json_decode($value) : NULL;
    return $data instanceof \stdClass ? $data : NULL;
  }

  /**
   * Sets the builder data.
   *
   * @param array<string, mixed>|string $data
   *   The data, or its JSON. JSON is stored as it is, so empty objects stay
   *   objects.
   */
  public function setData(array|string $data): self {
    $this->set('data', is_string($data) ? $data : json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    return $this;
  }

  /**
   * Whether the specification has been marked ready.
   */
  public function isReady(): bool {
    return $this->get('spec_status')->value === self::STATUS_READY;
  }

  /**
   * Gets the industry code, for example KUVA.
   */
  public function getIndustry(): ?string {
    return $this->get('application_industry')->value;
  }

  /**
   * Values of a multi-value list field.
   *
   * @return string[]
   *   The values.
   */
  public function getListValues(string $field): array {
    return array_values(array_filter(array_map('strval', array_column($this->get($field)->getValue(), 'value'))));
  }

  /**
   * A single-line text field.
   */
  private static function text(TranslatableMarkup $label, int $weight): BaseFieldDefinition {
    return BaseFieldDefinition::create('string')
      ->setLabel($label)
      ->setSetting('max_length', 255)
      ->setDisplayOptions('form', ['type' => 'string_textfield', 'weight' => $weight])
      ->setDisplayConfigurable('form', TRUE)
      ->setDisplayConfigurable('view', TRUE);
  }

  /**
   * A multi-line text field.
   */
  private static function longText(TranslatableMarkup $label, int $weight): BaseFieldDefinition {
    return BaseFieldDefinition::create('string_long')
      ->setLabel($label)
      ->setDisplayOptions('form', [
        'type' => 'string_textarea',
        'weight' => $weight,
        'settings' => ['rows' => 3],
      ])
      ->setDisplayConfigurable('form', TRUE)
      ->setDisplayConfigurable('view', TRUE);
  }

  /**
   * A multi-value list field shown as checkboxes.
   */
  private static function options(TranslatableMarkup $label, string $function, int $weight): BaseFieldDefinition {
    return BaseFieldDefinition::create('list_string')
      ->setLabel($label)
      ->setCardinality(FieldStorageDefinitionInterface::CARDINALITY_UNLIMITED)
      ->setSetting('allowed_values_function', $function)
      ->setDisplayOptions('form', ['type' => 'options_buttons', 'weight' => $weight])
      ->setDisplayConfigurable('form', TRUE)
      ->setDisplayConfigurable('view', TRUE);
  }

  /**
   * A boolean field shown as a checkbox.
   */
  private static function checkbox(TranslatableMarkup $label, int $weight): BaseFieldDefinition {
    return BaseFieldDefinition::create('boolean')
      ->setLabel($label)
      ->setDefaultValue(FALSE)
      ->setDisplayOptions('form', [
        'type' => 'boolean_checkbox',
        'weight' => $weight,
        'settings' => ['display_label' => TRUE],
      ])
      ->setDisplayConfigurable('form', TRUE)
      ->setDisplayConfigurable('view', TRUE);
  }

}

<?php

declare(strict_types=1);

namespace Drupal\grants_form_builder\Form;

use Drupal\Core\Entity\ContentEntityForm;
use Drupal\Core\Form\FormStateInterface;
use Drupal\Core\Url;
use Drupal\grants_form_builder\Access\FormSpecificationAccessControlHandler;
use Drupal\grants_form_builder\Entity\FormSpecification;

/**
 * Form for the basic information and pages of a form specification.
 *
 * The basic information uses regular field widgets. The pages are built with
 * the React form builder, which keeps its state in a hidden field.
 *
 * The same form in the "view" operation is shown read-only.
 */
final class FormSpecificationForm extends ContentEntityForm {

  /**
   * {@inheritdoc}
   *
   * @param array<string, mixed> $form
   *   The form.
   * @param \Drupal\Core\Form\FormStateInterface $form_state
   *   The form state.
   *
   * @return array<string, mixed>
   *   The form.
   */
  public function form(array $form, FormStateInterface $form_state): array {
    $form = parent::form($form, $form_state);
    $entity = $this->getEntity();
    assert($entity instanceof FormSpecification);
    $readOnly = $this->isReadOnly();

    $weight = 0;
    foreach ($this->groups() as $group => $info) {
      $form[$group] = [
        '#type' => 'details',
        '#title' => $info['title'],
        '#open' => TRUE,
        '#weight' => $weight++,
      ];
      foreach ($info['fields'] as $field) {
        if (isset($form[$field])) {
          $form[$field]['#group'] = $group;
        }
      }
    }

    if ($entity->isNew()) {
      $account = $this->currentUser();
      $form['orderer_name']['widget'][0]['value']['#default_value'] ??= $account->getDisplayName();
      $form['orderer_email']['widget'][0]['value']['#default_value'] ??= $account->getEmail();
    }

    $this->limitIndustries($form);

    $form['builder'] = [
      '#type' => 'details',
      '#title' => $this->t('Form pages'),
      '#description' => $this->t('Build the pages of the form. Save and select View to see the form as applicants will see it. Conditions are written in the Additional information section above.'),
      '#open' => TRUE,
      '#weight' => $weight++,
      'app' => [
        '#markup' => '<div id="grants-form-builder" class="form-builder"></div>',
      ],
    ];
    $form['builder_data'] = [
      '#type' => 'hidden',
      '#default_value' => $entity->get('data')->value ?: '{}',
      '#attributes' => ['id' => 'grants-form-builder-data'],
    ];

    if ($readOnly) {
      $form['#disabled'] = TRUE;
      $this->messenger()->addStatus($entity->isReady() && !$entity->access('update')
        ? $this->t('This specification has been marked ready and can no longer be edited. Contact the grants service administrators if it needs changes.')
        : $this->t('You are viewing the specification.'));
    }

    $form['#attributes']['class'][] = 'form-specification-form';
    $form['#attached']['library'][] = 'grants_form_builder/builder';
    $form['#attached']['drupalSettings']['grants_form_builder'] = [
      'reference' => Url::fromRoute('grants_form_builder.reference')->toString(),
      'read_only' => $readOnly,
    ];

    return $form;
  }

  /**
   * {@inheritdoc}
   *
   * @param array<string, mixed> $form
   *   The form.
   * @param \Drupal\Core\Form\FormStateInterface $form_state
   *   The form state.
   *
   * @return array<string, mixed>
   *   The actions.
   */
  protected function actions(array $form, FormStateInterface $form_state): array {
    if ($this->isReadOnly()) {
      return [];
    }
    $actions = parent::actions($form, $form_state);
    $actions['submit']['#value'] = $this->t('Save');
    if (!$this->getEntity()->isNew()) {
      $actions['view'] = [
        '#type' => 'link',
        '#title' => $this->t('View'),
        '#url' => $this->getEntity()->toUrl(),
        '#attributes' => [
          'class' => ['button'],
          'title' => $this->t('Shows the saved version of the form. Save your changes first.'),
        ],
        '#weight' => 6,
      ];
    }
    return $actions;
  }

  /**
   * {@inheritdoc}
   *
   * @param array<mixed> $form
   *   The form.
   * @param \Drupal\Core\Form\FormStateInterface $form_state
   *   The form state.
   *
   * @return \Drupal\Core\Entity\ContentEntityInterface
   *   The validated entity.
   */
  public function validateForm(array &$form, FormStateInterface $form_state) {
    $data = json_decode((string) $form_state->getValue('builder_data'), TRUE);
    if (!is_array($data)) {
      $form_state->setErrorByName('builder_data', $this->t('The form pages could not be saved. Reload the page and try again.'));
    }
    return parent::validateForm($form, $form_state);
  }

  /**
   * {@inheritdoc}
   *
   * @param \Drupal\Core\Entity\EntityInterface $entity
   *   The entity.
   * @param array<string, mixed> $form
   *   The form.
   * @param \Drupal\Core\Form\FormStateInterface $form_state
   *   The form state.
   */
  protected function copyFormValuesToEntity($entity, array $form, FormStateInterface $form_state): void {
    parent::copyFormValuesToEntity($entity, $form, $form_state);
    $raw = (string) $form_state->getValue('builder_data');
    if ($entity instanceof FormSpecification && is_array(json_decode($raw, TRUE))) {
      // Store the JSON as it is, so empty objects stay objects.
      $entity->setData($raw);
    }
  }

  /**
   * {@inheritdoc}
   *
   * @param array<string, mixed> $form
   *   The form.
   * @param \Drupal\Core\Form\FormStateInterface $form_state
   *   The form state.
   */
  public function save(array $form, FormStateInterface $form_state): int {
    $result = parent::save($form, $form_state);
    $entity = $this->getEntity();

    $this->messenger()->addStatus($this->t('Saved the form specification %label.', ['%label' => $entity->label()]));
    $form_state->setRedirectUrl($entity->access('update')
      ? $entity->toUrl('edit-form')
      : $entity->toUrl('collection'));

    return $result;
  }

  /**
   * Fields grouped into details elements, in order.
   *
   * @return array<string, array{title: \Drupal\Core\StringTranslation\TranslatableMarkup, fields: string[]}>
   *   Groups keyed by element name.
   */
  private function groups(): array {
    return [
      'basic' => [
        'title' => $this->t('Basic information'),
        'fields' => [
          'label',
          'name_sv',
          'name_en',
          'application_type_id',
          'application_industry',
          'spec_status',
          'description',
        ],
      ],
      'orderer' => [
        'title' => $this->t('Orderer'),
        'fields' => ['orderer_name', 'orderer_email'],
      ],
      'settings' => [
        'title' => $this->t('Settings'),
        'fields' => [
          'application_target_group',
          'applicant_types',
          'acting_years',
          'application_period',
          'application_continuous',
          'disable_copying',
          'avus2_base',
          'tpr_service_channel',
          'errand_service',
        ],
      ],
      'subventions' => [
        'title' => $this->t('Subvention types'),
        'fields' => ['application_subvention_type', 'subvention_notes'],
      ],
      'additional' => [
        'title' => $this->t('Additional information'),
        'fields' => ['avus2_only', 'conditions'],
      ],
    ];
  }

  /**
   * Whether the form is shown read-only.
   */
  private function isReadOnly(): bool {
    return !$this->getEntity()->access($this->getEntity()->isNew() ? 'create' : 'update');
  }

  /**
   * Limits the industry options of builder users to their own industries.
   *
   * @param array<string, mixed> $form
   *   The form.
   */
  private function limitIndustries(array &$form): void {
    $account = $this->currentUser();
    if ($account->hasPermission('edit any grants form specification')) {
      return;
    }
    $industries = FormSpecificationAccessControlHandler::userIndustries($account);
    $widget = &$form['application_industry']['widget'];
    if (!$industries || !isset($widget['#options'])) {
      return;
    }

    $entity = $this->getEntity();
    assert($entity instanceof FormSpecification);
    $current = $entity->getIndustry();
    $widget['#options'] = array_filter(
      $widget['#options'],
      fn ($key) => $key === '_none' || $key === $current || in_array($key, $industries, TRUE),
      ARRAY_FILTER_USE_KEY,
    );
  }

}

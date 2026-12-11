<?php

declare(strict_types=1);

namespace Drupal\grants_form_builder;

use Drupal\Core\Cache\CacheableMetadata;
use Drupal\Core\Entity\EntityInterface;
use Drupal\Core\Entity\EntityListBuilder;
use Drupal\Core\Entity\EntityTypeInterface;
use Drupal\Core\Session\AccountInterface;
use Drupal\Core\Url;
use Symfony\Component\DependencyInjection\ContainerInterface;

/**
 * Operations for form specifications.
 *
 * The listing itself is the form_specifications view, which uses these
 * operations through its entity operations field.
 */
final class FormSpecificationListBuilder extends EntityListBuilder {

  /**
   * The current user.
   */
  protected AccountInterface $currentUser;

  /**
   * {@inheritdoc}
   */
  public static function createInstance(ContainerInterface $container, EntityTypeInterface $entity_type): static {
    $instance = parent::createInstance($container, $entity_type);
    $instance->currentUser = $container->get('current_user');
    return $instance;
  }

  /**
   * {@inheritdoc}
   *
   * @return array<string, array<string, mixed>>
   *   The operations.
   */
  protected function getDefaultOperations(EntityInterface $entity, ?CacheableMetadata $cacheability = NULL): array {
    $operations = parent::getDefaultOperations($entity, $cacheability);
    $cacheability?->addCacheContexts(['user.permissions']);
    $canView = $entity->access('view');

    // Shows the saved form as applicants will see it.
    if ($canView) {
      $operations['view'] = [
        'title' => $this->t('View'),
        // After Edit, so Edit is the default button when it is available.
        'weight' => 15,
        'url' => $entity->toUrl(),
      ];
    }

    if ($canView && $this->currentUser->hasPermission('use grants form builder')) {
      $operations['copy'] = [
        'title' => $this->t('Copy as a template'),
        'weight' => 20,
        'url' => Url::fromRoute('grants_form_builder.copy', ['form_specification' => $entity->id()]),
      ];
    }

    if ($this->currentUser->hasPermission('export grants form specifications')) {
      $operations['export'] = [
        'title' => $this->t('Export JSON'),
        'weight' => 30,
        'url' => Url::fromRoute('grants_form_builder.export', ['form_specification' => $entity->id()]),
      ];
    }

    if (isset($operations['edit'])) {
      $operations['edit']['weight'] = 0;
    }
    if (isset($operations['delete'])) {
      $operations['delete']['weight'] = 100;
    }

    return $operations;
  }

}

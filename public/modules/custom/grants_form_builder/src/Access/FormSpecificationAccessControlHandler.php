<?php

declare(strict_types=1);

namespace Drupal\grants_form_builder\Access;

use Drupal\Core\Access\AccessResult;
use Drupal\Core\Access\AccessResultInterface;
use Drupal\Core\Entity\EntityAccessControlHandler;
use Drupal\Core\Entity\EntityInterface;
use Drupal\Core\Session\AccountInterface;
use Drupal\grants_form_builder\Entity\FormSpecification;
use Drupal\user\Entity\User;

/**
 * Access control for form specifications.
 *
 * Admins manage all specifications. Builder users see and edit the
 * specifications of their own industries (and the ones they created) until
 * the specification is marked ready.
 */
final class FormSpecificationAccessControlHandler extends EntityAccessControlHandler {

  /**
   * {@inheritdoc}
   */
  protected function checkAccess(EntityInterface $entity, $operation, AccountInterface $account): AccessResultInterface {
    $any = AccessResult::allowedIfHasPermission($account, 'edit any grants form specification');
    if ($any->isAllowed() || !$entity instanceof FormSpecification) {
      return $any;
    }

    $result = AccessResult::allowedIfHasPermission($account, 'use grants form builder')
      ->andIf(AccessResult::allowedIf(self::canSee($entity, $account)))
      ->cachePerUser()
      ->addCacheTags(['user:' . $account->id()])
      ->addCacheableDependency($entity);

    // A specification marked ready is locked: the builder user can still
    // view it, but only admins can change or delete it.
    if ($operation !== 'view') {
      $result = $result->andIf(AccessResult::allowedIf(!$entity->isReady())->addCacheableDependency($entity));
    }

    return $result;
  }

  /**
   * Builder users may create specifications.
   *
   * @param \Drupal\Core\Session\AccountInterface $account
   *   The account.
   * @param array<string, mixed> $context
   *   The context.
   * @param string|null $entity_bundle
   *   The bundle, unused.
   */
  protected function checkCreateAccess(AccountInterface $account, array $context, $entity_bundle = NULL): AccessResultInterface {
    return AccessResult::allowedIfHasPermission($account, 'use grants form builder');
  }

  /**
   * Whether a builder user may see the specification.
   *
   * Users see the specifications of their own industries. The specifications
   * they created stay visible even if the industry is changed.
   */
  public static function canSee(FormSpecification $entity, AccountInterface $account): bool {
    if (!$account->isAuthenticated()) {
      return FALSE;
    }
    if ((int) $entity->getOwnerId() === (int) $account->id()) {
      return TRUE;
    }
    return in_array($entity->getIndustry(), self::userIndustries($account), TRUE);
  }

  /**
   * Industry codes of the user, from the user's field_industry.
   *
   * @return string[]
   *   Industry codes, for example ['KUVA'].
   */
  public static function userIndustries(AccountInterface $account): array {
    $user = $account->isAuthenticated() ? User::load($account->id()) : NULL;
    if (!$user || !$user->hasField('field_industry')) {
      return [];
    }
    return array_values(array_filter(array_column($user->get('field_industry')->getValue(), 'value')));
  }

}

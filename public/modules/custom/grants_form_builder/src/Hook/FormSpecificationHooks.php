<?php

declare(strict_types=1);

namespace Drupal\grants_form_builder\Hook;

use Drupal\block\Entity\Block;
use Drupal\Core\Hook\Attribute\Hook;
use Drupal\Core\Render\Element;
use Drupal\Core\Routing\RouteMatchInterface;
use Drupal\Core\Session\AccountProxyInterface;
use Drupal\grants_form_builder\Access\FormSpecificationAccessControlHandler;
use Drupal\views\Plugin\views\query\QueryPluginBase;
use Drupal\views\Plugin\views\query\Sql;
use Drupal\views\ViewExecutable;

/**
 * Hook implementations for the form builder.
 */
final class FormSpecificationHooks {

  public function __construct(
    private readonly AccountProxyInterface $currentUser,
    private readonly RouteMatchInterface $routeMatch,
  ) {}

  /**
   * Implements hook_views_query_alter().
   *
   * Builder users only see the specifications of their own industries and
   * the ones they created.
   */
  #[Hook('views_query_alter')]
  public function viewsQueryAlter(ViewExecutable $view, QueryPluginBase $query): void {
    if (
      $view->id() !== 'form_specifications' ||
      !$query instanceof Sql ||
      $this->currentUser->hasPermission('edit any grants form specification')
    ) {
      return;
    }

    $table = $view->storage->get('base_table');
    $group = (string) $query->setWhereGroup('OR');
    $query->addWhere($group, "$table.uid", (string) $this->currentUser->id());

    $industries = FormSpecificationAccessControlHandler::userIndustries($this->currentUser);
    if ($industries) {
      $query->addWhere($group, "$table.application_industry", $industries, 'IN');
    }
  }

  /**
   * Implements hook_preprocess_HOOK() for page.
   *
   * The preview page shows only the main content, tabs and messages,
   * without the header, footer and other blocks of the front-end theme.
   *
   * @param array<string, mixed> $variables
   *   The variables.
   */
  #[Hook('preprocess_page')]
  public function preprocessPage(array &$variables): void {
    if ($this->routeMatch->getRouteName() !== 'entity.form_specification.canonical') {
      return;
    }

    $keep = ['system_main_block', 'local_tasks_block', 'system_messages_block'];
    foreach (Element::children($variables['page']) as $region) {
      if (!is_array($variables['page'][$region])) {
        continue;
      }
      foreach (Element::children($variables['page'][$region]) as $key) {
        // Blocks may be lazy builders without #plugin_id, so check the block
        // configuration entity.
        $plugin = $variables['page'][$region][$key]['#plugin_id'] ?? Block::load($key)?->getPluginId();
        if ($key !== 'system_main' && !in_array($plugin, $keep, TRUE)) {
          unset($variables['page'][$region][$key]);
        }
      }
    }
    $variables['attributes']['class'][] = 'form-builder-preview-page';
  }

}

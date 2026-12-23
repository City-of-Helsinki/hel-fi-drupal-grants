<?php

declare(strict_types=1);

namespace Drupal\autologout_extend\Hook;

use Drupal\Core\Hook\Attribute\Hook;
use Symfony\Component\HttpFoundation\RequestStack;

/**
 * Hook implementations for autologout.
 */
class AutologoutHooks {

  public function __construct(protected RequestStack $requestStack) {}

  /**
   * Implements hook_autologout_prevent().
   *
   * @return bool
   *   Returns TRUE if the request is an automatic draft save.
   */
  #[Hook('autologout_prevent')]
  public function autologoutPrevent(): bool {
    $request = $this->requestStack->getCurrentRequest();

    // Do not count automatic draft saves as user activity.
    return $request && $request->isMethod('PATCH') && $request->query->getBoolean('autosave');
  }

}

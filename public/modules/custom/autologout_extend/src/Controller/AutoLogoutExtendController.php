<?php

namespace Drupal\autologout_extend\Controller;

use Drupal\autologout\Controller\AutologoutController;
use Drupal\Core\Access\CsrfTokenGenerator;
use Drupal\Core\Url;
use Symfony\Component\DependencyInjection\ContainerInterface;
use Symfony\Component\HttpFoundation\RedirectResponse;

/**
 * Override controller function for autologout route.
 */
class AutoLogoutExtendController extends AutologoutController {

  /**
   * The CSRF token generator.
   *
   * @var \Drupal\Core\Access\CsrfTokenGenerator
   */
  protected CsrfTokenGenerator $csrfToken;

  /**
   * {@inheritdoc}
   */
  public static function create(ContainerInterface $container) {
    $instance = parent::create($container);
    $instance->csrfToken = $container->get('csrf_token');
    return $instance;
  }

  /**
   * Alternative logout.
   *
   * @return \Symfony\Component\HttpFoundation\RedirectResponse
   *   Returns the redirect to the logout route.
   */
  public function altLogout() {
    if ($this->currentUser()->isAnonymous()) {
      return parent::altLogout();
    }

    // Log out without a confirmation form.
    $url = Url::fromRoute('user.logout');
    $url->setOption('query', ['token' => $this->csrfToken->get($url->getInternalPath())]);

    return new RedirectResponse($url->toString());
  }

  /**
   * Get the time remaining before the user is logged out.
   *
   * @return \Drupal\Core\Ajax\AjaxResponse
   *   Returns the remaining time of the session.
   */
  public function ajaxGetRemainingTime() {
    $request = $this->requestStack->getCurrentRequest();

    // Use the activity of the session instead of a single tab.
    $request->query->remove('uactive');
    $request->request->remove('uactive');

    return parent::ajaxGetRemainingTime();
  }

}

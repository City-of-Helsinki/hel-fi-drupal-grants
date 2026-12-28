<?php

declare(strict_types=1);

namespace Drupal\Tests\autologout_extend\Kernel;

use Drupal\autologout_extend\Controller\AutoLogoutExtendController;
use Drupal\autologout_extend\Hook\AutologoutHooks;
use Drupal\Core\Session\UserSession;
use Drupal\KernelTests\KernelTestBase;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RunTestsInSeparateProcesses;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\HttpFoundation\Session\Session;
use Symfony\Component\HttpFoundation\Session\Storage\MockArraySessionStorage;

/**
 * Tests the autologout overrides.
 */
#[Group('autologout_extend')]
#[RunTestsInSeparateProcesses]
final class AutoLogoutExtendControllerTest extends KernelTestBase {

  /**
   * {@inheritdoc}
   */
  protected static $modules = [
    'system',
    'user',
    'autologout',
    'autologout_extend',
  ];

  /**
   * {@inheritdoc}
   */
  protected function setUp(): void {
    parent::setUp();
    $this->installSchema('user', ['users_data']);
    $this->installConfig(['autologout']);
    $this->container->get('current_user')->setAccount(new UserSession(['uid' => 2]));
  }

  /**
   * Tests that the logout redirect has a valid token.
   */
  public function testLogoutRedirectHasValidToken(): void {
    $response = AutoLogoutExtendController::create($this->container)->altLogout();
    $target = Request::create($response->getTargetUrl());
    $token = $target->query->getString('token');

    $this->assertStringEndsWith('/user/logout', $target->getPathInfo());
    $this->assertTrue($this->container->get('csrf_token')->validate($token, 'user/logout'));
  }

  /**
   * Tests that an idle tab gets the remaining time of the session.
   */
  public function testIdleTabGetsRemainingTimeOfSession(): void {
    $request = Request::create('/', 'POST', ['uactive' => 'false']);
    $request->setSession(new Session(new MockArraySessionStorage()));
    $request->getSession()->set('autologout_last', time());
    $this->container->get('request_stack')->push($request);

    $commands = AutoLogoutExtendController::create($this->container)->ajaxGetRemainingTime()->getCommands();

    $this->assertGreaterThan(0, $commands[1]['settings']['time']);
  }

  /**
   * Tests that only automatic draft saves are skipped as user activity.
   */
  public function testOnlyAutomaticDraftSaveIsSkippedAsActivity(): void {
    foreach ([
      ['PATCH', '/?autosave=1', TRUE],
      ['PATCH', '/', FALSE],
      ['GET', '/?autosave=1', FALSE],
    ] as [$method, $uri, $expected]) {
      $requestStack = new RequestStack();
      $requestStack->push(Request::create($uri, $method));

      $this->assertSame($expected, (new AutologoutHooks($requestStack))->autologoutPrevent());
    }
  }

}

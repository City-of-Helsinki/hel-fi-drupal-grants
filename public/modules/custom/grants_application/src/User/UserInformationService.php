<?php

declare(strict_types=1);

namespace Drupal\grants_application\User;

use Drupal\Core\DependencyInjection\AutowireTrait;
use Drupal\grants_profile\GrantsProfileService;
use Drupal\helfi_helsinki_profiili\DTO\HelsinkiProfiiliUser;
use Drupal\helfi_helsinki_profiili\HelsinkiProfiiliUserData;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Class to handle user specific information.
 */
class UserInformationService {

  use AutowireTrait;

  /**
   * The constructor.
   *
   * @param \Drupal\grants_profile\GrantsProfileService $grantsProfileService
   *   The grants profile service.
   * @param \Drupal\helfi_helsinki_profiili\HelsinkiProfiiliUserData $helfiHelsinkiProfiiliUserdata
   *   The helsinki profiili user data.
   */
  public function __construct(
    #[Autowire(service: 'grants_profile.service')]
    private GrantsProfileService $grantsProfileService,
    #[Autowire(service: 'helfi_helsinki_profiili.userdata')]
    private HelsinkiProfiiliUserData $helfiHelsinkiProfiiliUserdata,
  ) {
  }

  /**
   * Get the grants profile attachments.
   *
   * This can be used to get the files attached to grants profile.
   *
   * @return array
   *   An array of profile attachments.
   */
  public function getGrantsProfileAttachments(): array {
    $selectedCompany = $this->grantsProfileService->getSelectedRoleData();
    if (!$selectedCompany) {
      throw new \Exception('Unable to get selected company data.');
    }
    $profile = $this->grantsProfileService->getGrantsProfile($selectedCompany, FALSE);
    return $profile->getAttachments();
  }

  /**
   * Get the grants profile data fetched from ATV.
   *
   * @todo Figure out what this data actually is
   * and document it here.
   *
   * @return \Drupal\grants_application\User\GrantsProfile
   *   The grants profile.
   */
  public function getGrantsProfileContent(): GrantsProfile {
    $selectedCompany = $this->grantsProfileService->getSelectedRoleData();
    if (!$selectedCompany) {
      throw new \Exception('Unable to get selected company data.');
    }
    $data = $this->grantsProfileService->getGrantsProfileContent($selectedCompany);
    return new GrantsProfile($data);
  }

  /**
   * Get the selected company.
   *
   * @todo Figure out what this actually is
   * and document it here.
   * Original code uses $selectedCompany.
   *
   * @return array
   *   Array containing selected company data.
   */
  public function getSelectedCompany(): array {
    return $this->grantsProfileService->getSelectedRoleData();
  }

  /**
   * Get the applicant type.
   *
   * @todo Figure out what applicant type actually is
   * and document it here.
   *
   * @return string
   *   The applicant type
   */
  public function getApplicantType(): ?string {
    return $this->grantsProfileService->getApplicantType();
  }

  /**
   * Get the user data parsed from the ID token.
   *
   * User data is the payload of the JWT token returned
   * by helsinki profiili on login. The JWT token is stored
   * in the session, so users should not be able to modify
   * it on their own.
   *
   * @return \Drupal\helfi_helsinki_profiili\DTO\HelsinkiProfiiliUser
   *   The user data.
   *
   * @throws \Drupal\helfi_helsinki_profiili\ProfiiliException
   *   If parsing the JWT token fails.
   */
  public function getUserData(): HelsinkiProfiiliUser {
    return $this->helfiHelsinkiProfiiliUserdata->getUserData();
  }

  /**
   * Get the user profile data.
   *
   * @todo Figure out what this actually is
   * and document it here.
   *
   * @return array
   *   The user profile data.
   */
  public function getUserProfileData(): array {
    return $this->helfiHelsinkiProfiiliUserdata->getUserProfileData();
  }

  /**
   * Get applicant information.
   *
   * Original implementation: ApplicationInitService.
   *
   * @todo Figure out what this actually is
   * and refactor.
   *
   * @return array
   *   The applicant information.
   */
  public function getApplicantInformation(array $selectedCompany, array $companyData, HelsinkiProfiiliUser $userData, array $userProfileData): array {
    return match ($selectedCompany["type"]) {
      'registered_community' => [
        'applicantType' => $selectedCompany["type"],
        'applicant_type' => $selectedCompany["type"],
        'communityOfficialName' => $selectedCompany["name"],
        'companyNumber' => $selectedCompany["identifier"],
        'registrationDate' => $companyData["registrationDate"],
        'home' => $companyData["companyHome"],
        'communityOfficialNameShort' => $companyData["companyNameShort"],
        'foundingYear' => $companyData["foundingYear"],
        'homePage' => $companyData["companyHomePage"],
      ],
      'unregistered_community' => [
        'applicantType' => $selectedCompany["type"],
        'applicant_type' => $selectedCompany["type"],
        'communityOfficialName' => $companyData["companyName"],
        'firstname' => $userData->given_name,
        'lastname' => $userData->family_name,
        'socialSecurityNumber' => $userProfileData["myProfile"]["verifiedPersonalInformation"]["nationalIdentificationNumber"] ?? '',
        'email' => $userData->email,
        'street' => $companyData["addresses"][0]["street"],
        'city' => $companyData["addresses"][0]["city"],
        'postCode' => $companyData["addresses"][0]["postCode"],
        'country' => $companyData["addresses"][0]["country"],
      ],
      'private_person' => [
        'applicantType' => $selectedCompany["type"],
        'applicant_type' => $selectedCompany["type"],
        'firstname' => $userData->given_name,
        'lastname' => $userData->family_name,
        'socialSecurityNumber' => $userProfileData["myProfile"]["verifiedPersonalInformation"]["nationalIdentificationNumber"] ?? '',
        'email' => $userData->email,
        'street' => $companyData["addresses"][0]["street"] ?? '',
        'city' => $companyData["addresses"][0]["city"] ?? '',
        'postCode' => $companyData["addresses"][0]["postCode"] ?? '',
        'country' => $companyData["addresses"][0]["country"] ?? '',
      ],
      default => [],
    };
  }

  /**
   * Get the applicant type id.
   *
   * Original values, ApplicantInfoService.
   *
   * @return int
   *   The applicant type id.
   */
  public function getApplicantTypeId(): int {
    return match ($this->getApplicantType()) {
      'private_person' => 0,
      'unregistered_community' => 1,
      'registered_community' => 2,
    };
  }

}

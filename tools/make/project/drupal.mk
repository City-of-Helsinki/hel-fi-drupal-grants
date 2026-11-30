APPLICATION_SUBMISSION_ID := \Drupal\grants_application\Entity\ApplicationSubmission::create()->getEntityTypeId()

PHONY += drush-reinstall-application-submission
drush-reinstall-application-submission: ## Reinstall the application submission entity type
	$(call step,Reinstall the application submission entity type...\n)
	$(call drush,php:eval '\Drupal::entityDefinitionUpdateManager()->uninstallEntityType(\Drupal::entityDefinitionUpdateManager()->getEntityType($(APPLICATION_SUBMISSION_ID)));')
	$(call drush,php:eval '\Drupal::entityDefinitionUpdateManager()->installEntityType(\Drupal::entityTypeManager()->getDefinition($(APPLICATION_SUBMISSION_ID)));')
	$(call drush,cr)

# Run after the other fresh targets.
.SECONDEXPANSION:
fresh: $$(DRUPAL_FRESH_TARGETS) drush-reinstall-application-submission

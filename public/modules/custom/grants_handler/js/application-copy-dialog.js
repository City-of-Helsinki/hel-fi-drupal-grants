(function (Drupal, drupalSettings, once) {
  Drupal.behaviors.copyApplicationModalForm = {
    attach: function (context) {
      once('copy-application-dialog', '#copy-application-button', context).forEach((triggerButton) => {
        triggerButton.addEventListener('click', function (event) {
          event.preventDefault();

          const { htmlContent, copyUrl } = drupalSettings.grants_handler;

          Drupal.grantsDialog.open({
            title: Drupal.t('Copy application'),
            content: htmlContent,
            className: 'application-copy-dialog',
            actionText: Drupal.t('Copy application'),
            backText: Drupal.t('Close', {}, { context: 'grants_handler' }),
            closeText: Drupal.t('Close', {}, { context: 'grants_handler' }),
            onAction: () => {
              window.location.href = copyUrl;
            },
          });
        });
      });
    },
  };
})(Drupal, drupalSettings, once);

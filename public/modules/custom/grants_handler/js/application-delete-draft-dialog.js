(function (Drupal, once) {
  Drupal.behaviors.deleteDraftDialogForm = {
    attach: function (context) {
      /**
       * Fetches the CSRF token from Drupal.
       *
       * @returns {Promise<string>} - The CSRF token
       */
      const fetchToken = async () => {
        let token = '';
        try {
          const response = await fetch('/session/token');
          token = response?.ok ? await response.text() : '';
        } catch (error) {
          console.error(error);
        }

        return token || '';
      }

      /**
       * Deletes the draft application.
       *
       * @param {HTMLElement} button - The button element that was clicked
       * @returns {Promise<string>} - The URL of the redirect
       */
      const deleteDraft = async (button) => {
        const token = await fetchToken();
        if (!token) {
          return '';
        }

        try {
          const response = await fetch(button.getAttribute('href'), {
            method: 'POST',
            headers: {
              'X-CSRF-Token': token,
            },
          });
          const data = await response.json();
          return data.redirectUrl;
        } catch (error) {
          console.error(error);
          return '';
        }
      }

      /**
       * Display an error message.
       *
       * @param {string} message - The error message
       */
      const displayErrorMessage = (message) => {
        const messages = new Drupal.Message();
        messages.add(message, {type: 'error'});
        document.querySelector('[data-drupal-messages]').scrollIntoView({ behavior: 'smooth' });
      }

      once('delete-draft-dialog', '.js-delete-draft-link', context).forEach(button => {
        button.addEventListener('click', function (event) {
          event.preventDefault();

          Drupal.grantsDialog.open({
            title: Drupal.t('Delete application', {}, { context: 'grants_handler_dialog' }),
            content: Drupal.t('Are you sure you want to delete the application?', {}, { context: 'grants_handler_dialog' }),
            variant: 'danger',
            icon: 'alert-circle',
            actionText: Drupal.t('Delete', {}, { context: 'grants_handler_dialog' }),
            actionIcon: 'trash',
            backText: Drupal.t('Cancel', {}, { context: 'grants_handler_dialog' }),
            closeText: Drupal.t('Close', {}, { context: 'grants_handler' }),
            busyOnAction: true,
            onAction: async (dialog) => {
              const url = await deleteDraft(button);
              if (url) {
                window.location.href = url;
                return;
              }
              dialog.close();
              displayErrorMessage(Drupal.t('Deleting application failed. Please try again or contact support.', {}, { context: 'grants_handler_dialog' }));
            },
          });
        });
      });
    },
  };
})(Drupal, once);

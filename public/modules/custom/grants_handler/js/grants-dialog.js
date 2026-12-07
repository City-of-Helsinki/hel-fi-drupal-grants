/**
 * @file
 * Grants dialog.
 */
(function (Drupal) {
  const DIALOG_ID = 'helfi-dialog';

  let openHandle = null;

  /**
   * Locks or unlocks page scrolling behind the dialog.
   *
   * @param {boolean} enable - Whether to lock scrolling.
   */
  const lockScroll = (enable) => {
    if (enable) {
      document.body.style.paddingRight = `${window.innerWidth - document.documentElement.clientWidth}px`;
    } else {
      document.body.style.removeProperty('padding-right');
    }
    document.documentElement.classList.toggle('noscroll', enable);
  };

  /**
   * Creates a button element.
   *
   * @param {string} id - The element id.
   * @param {string} className - The element class.
   * @param {Object} attributes - Additional attributes.
   *
   * @return {HTMLButtonElement} The button.
   */
  const createButton = (id, className, attributes = {}) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = id;
    button.className = className;
    Object.entries(attributes).forEach(([name, value]) => button.setAttribute(name, value));
    return button;
  };

  Drupal.grantsDialog = {

    /**
     * Opens a modal dialog.
     *
     * @param {Object} options - The dialog options.
     * @param {string} options.title - The dialog title.
     * @param {string|Node} options.content - The dialog content. A string is
     *   inserted as HTML, so it must be trusted (translated or server
     *   rendered) markup.
     * @param {string} options.variant - '' or 'danger'.
     * @param {string} options.icon - Optional hel-icon name for the title.
     * @param {string} options.className - Extra class for the <dialog>.
     * @param {string} options.actionText - Text of the action button. The
     *   button is omitted when empty.
     * @param {string} options.actionIcon - Optional hel-icon name for the
     *   action button.
     * @param {Function} options.onAction - Called with the dialog handle when
     *   the action button is clicked. May return a promise.
     * @param {boolean} options.busyOnAction - Whether to lock the dialog and
     *   show a throbber while onAction runs.
     * @param {string} options.backText - Text of the secondary button that
     *   closes the dialog. The button is omitted when empty.
     * @param {string} options.closeText - Visually hidden label of the close
     *   (X) button. The button is omitted when empty.
     * @param {Function} options.onClose - Called once when the dialog closes,
     *   however it was closed.
     *
     * @return {{element: HTMLDialogElement, close: Function, setBusy: Function}}
     */
    open: ({
      title = Drupal.t('Attention', {}, { context: 'grants_handler' }),
      content = '',
      variant = '',
      icon = '',
      className = '',
      actionText = '',
      actionIcon = '',
      onAction = null,
      busyOnAction = false,
      backText = '',
      closeText = '',
      onClose = null,
    } = {}) => {
      if (openHandle) {
        if (openHandle.element.open) {
          return openHandle;
        }
        openHandle.close();
      }

      let busy = false;

      const dialog = document.createElement('dialog');
      dialog.id = DIALOG_ID;
      dialog.className = ['dialog', 'grants-dialog', variant ? `dialog--${variant}` : '', className]
        .filter(Boolean)
        .join(' ');
      dialog.setAttribute('aria-labelledby', `${DIALOG_ID}__title`);

      const header = document.createElement('div');
      header.className = 'dialog__header';

      let closeButton = null;
      if (closeText) {
        closeButton = createButton(`${DIALOG_ID}__close-button`, 'dialog__close-button');
        const label = document.createElement('span');
        label.className = 'is-hidden';
        label.textContent = closeText;
        closeButton.append(label);
        header.append(closeButton);
      }

      const titleElement = document.createElement('h2');
      titleElement.className = 'dialog__title';
      titleElement.id = `${DIALOG_ID}__title`;
      titleElement.tabIndex = -1;
      if (icon) {
        const iconElement = document.createElement('span');
        iconElement.className = `hel-icon hel-icon--${icon}`;
        iconElement.setAttribute('role', 'img');
        iconElement.setAttribute('aria-hidden', 'true');
        titleElement.append(iconElement, ' ');
      }
      titleElement.append(title);
      header.append(titleElement);

      const contentElement = document.createElement('div');
      contentElement.className = 'dialog__content';
      if (content instanceof Node) {
        contentElement.append(content);
      } else {
        contentElement.innerHTML = content;
      }

      const actions = document.createElement('div');
      actions.className = 'dialog__actions';

      let actionButton = null;
      if (actionText) {
        const attributes = {
          'data-hds-component': 'button',
          'data-hds-variant': variant || 'primary',
        };
        if (actionIcon) {
          attributes['data-hds-icon-start'] = actionIcon;
        }
        actionButton = createButton(`${DIALOG_ID}__action-button`, 'dialog__action-button', attributes);
        actionButton.textContent = actionText;
        actions.append(actionButton);
      }

      let backButton = null;
      if (backText) {
        backButton = createButton(`${DIALOG_ID}__back-button`, 'dialog__action-button', {
          'data-hds-component': 'button',
          'data-hds-variant': 'secondary',
        });
        backButton.textContent = backText;
        actions.append(backButton);
      }

      dialog.append(header, contentElement, actions);

      let closed = false;

      const cleanUp = () => {
        if (closed) {
          return;
        }
        closed = true;
        if (dialog.open) {
          dialog.close();
        }
        dialog.remove();
        document.removeEventListener('keydown', preventEscWhenBusy, true);
        lockScroll(false);
        openHandle = null;
        if (onClose) {
          onClose();
        }
      };

      const handle = {
        element: dialog,
        close: cleanUp,

        setBusy: (enable) => {
          busy = enable;
          // Disabling the focused button would drop focus out of the dialog.
          if (enable && dialog.contains(document.activeElement)) {
            titleElement.focus();
          }
          dialog.querySelectorAll('button').forEach((button) => {
            button.disabled = enable;
          });

          const throbber = dialog.querySelector('.grants-dialog__throbber');
          if (enable && !throbber && Drupal.theme?.ajaxProgressThrobber) {
            dialog.insertAdjacentHTML(
              'beforeend',
              `<div class="grants-dialog__throbber">${Drupal.theme.ajaxProgressThrobber()}</div>`,
            );
          } else if (!enable && throbber) {
            throbber.remove();
          }
        },
      };

      actionButton?.addEventListener('click', async () => {
        if (busy || !onAction) {
          return;
        }
        if (busyOnAction) {
          handle.setBusy(true);
        }
        try {
          await onAction(handle);
        } catch (error) {
          console.error(error);
          handle.setBusy(false);
        }
      });

      backButton?.addEventListener('click', () => !busy && handle.close());
      closeButton?.addEventListener('click', () => !busy && handle.close());

      const preventEscWhenBusy = (event) => {
        if (busy && event.key === 'Escape') {
          event.preventDefault();
        }
      };
      dialog.addEventListener('cancel', (event) => busy && event.preventDefault());
      document.addEventListener('keydown', preventEscWhenBusy, true);

      // Closed by the browser, e.g. with Esc.
      dialog.addEventListener('close', cleanUp);

      document.body.append(dialog);
      lockScroll(true);
      dialog.showModal();
      titleElement.focus();
      openHandle = handle;

      return handle;
    },
  };
})(Drupal);

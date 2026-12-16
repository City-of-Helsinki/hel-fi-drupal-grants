import type { RJSFSchema } from '@rjsf/utils';
import { useAtomValue, type WritableAtom } from 'jotai';

import { getCurrentStepAtom } from '../store';
import type { RJSFFormData } from '../types/RJSFFormData';

// RJSFFormContainer passes these props, but none of the current static steps use them.
export const StaticStepsContainer = (_props: {
  formDataAtom: WritableAtom<RJSFFormData, [update: unknown], RJSFFormData>;
  schema: RJSFSchema;
}) => {
  const currentStep = useAtomValue(getCurrentStepAtom)[1];

  // @todo Bad use_preview.
  switch (currentStep.id) {
    case 'preview':
      return !drupalSettings.grants_react_form.use_preview ? (
        <h2 className='grants-form__page-title'>
          {Drupal.t('Confirm, preview and submit', {}, { context: 'Grants application: Steps' })}
        </h2>
      ) : null;
    //  At least for now, this page is never accessible.
    case 'ready':
      return null;
    default:
      return null;
  }
};

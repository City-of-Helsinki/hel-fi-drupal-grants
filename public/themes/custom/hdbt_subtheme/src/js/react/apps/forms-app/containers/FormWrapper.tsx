import type { RJSFSchema } from '@rjsf/utils';
import { captureException } from '@sentry/react';
import { useSetAtom, useStore } from 'jotai';
import { useAtomCallback } from 'jotai/utils';
import type { JSONSchema7Definition } from 'json-schema';
import { useCallback, useEffect } from 'react';
import { SubmitStates } from '../enum/SubmitStates';
import { useTranslateData } from '../hooks/useTranslateData';
import {
  type Avus2Data,
  avus2DataAtom,
  createFormDataAtom,
  discardStaleSession,
  formDataAtomRef,
  getApplicationNumberAtom,
  getFormDataAtom,
  getSubmitStatusAtom,
  initializeFormAtom,
  isBeingSubmittedAtom,
  isReadOnlyAtom,
  liveFormDataAtom,
  pushNotificationAtom,
} from '../store';
import type { ATVFile } from '../types/ATVFile';
import type { ResponseData } from '../types/Data';
import type { FormSchema } from '../types/FormSchema';
import type { RJSFFormData } from '../types/RJSFFormData';
import {
  addApplicantInfoStep,
  findFieldsWithOption,
  getNestedSchemaProperty,
  isDraft,
  setNestedProperty,
  stripExcludedFields,
} from '../utils';
import { RJSFFormContainer } from './RJSFFormContainer';

/**
 * Form config as returned by the backend.
 */
type FormResponseData = ResponseData & {
  form_data?: RJSFFormData;
  last_changed?: number;
};

/**
 * Get form paths for dangling arrays in dot notation.
 *
 * @param {unknown} element - current form element
 * @param {string} prefix - current form element path in dot notation
 *
 * @yields {string} - form element path
 */
function* getDanglingArrayPaths(element: unknown, prefix: string = ''): IterableIterator<string> {
  if (typeof element === 'object' && !Array.isArray(element) && element !== null) {
    // Functional loops mess up generator function, so use for - of loop here.
    for (const [key, value] of Object.entries(element)) {
      yield* getDanglingArrayPaths(value, `${prefix}.${key}`);
    }
  }

  // Element is an empty array when it should be object
  if (Array.isArray(element) && element.length === 0) {
    yield prefix;
  }

  // Element is array element with empty array as the only element
  if (Array.isArray(element) && element.length === 1 && Array.isArray(element[0]) && element[0].length === 0) {
    yield prefix;
  }
}

/**
 * Iterate over all attachments in a form data object.
 *
 * @param {unknown} element - Form data object
 *
 * @yields {ATVFile} - Attachment
 */
function* getAttachments(element: unknown): IterableIterator<ATVFile> {
  if (!element || typeof element !== 'object') {
    return;
  }

  if (Object.hasOwn(element, 'fileId')) {
    yield element as ATVFile;
  }

  for (const [, value] of Object.entries(element)) {
    yield* getAttachments(value);
  }
}

/**
 * Fix issue with backend returning arrays instead of empty objects.
 *
 * @todo see if this can be done in a less overengineered way
 *
 * @param {object} formData - Form data
 * @param {object} schema - Form schema
 *
 * @return {object} - Fixed form data
 */
const fixDanglingArrays = (formData: RJSFFormData | undefined, schema: RJSFSchema) => {
  if (!formData) {
    return formData;
  }

  const objectPaths = Array.from(getDanglingArrayPaths(formData));

  objectPaths.forEach((path) => {
    const schemaDefinition = schema?.definitions && getNestedSchemaProperty(schema.definitions, path);

    if (schemaDefinition && schemaDefinition.type === 'object') {
      setNestedProperty(formData, path, {});
    }
  });

  return formData;
};

/**
 * Transform data from source to include:
 * - Static applicant info form step as the first step
 * - Add _step property to each form step
 * - Add _isSection property to each form section
 *
 * @param {object} data - Raw data from server
 * @return {object} - Resulting data
 */
const transformData = (data: FormResponseData) => {
  const { settings, form_data: formData, schema: originalSchema, ui_schema: originalUiSchema } = data;

  const [schema, ui_schema] = addApplicantInfoStep(originalSchema, originalUiSchema, settings?.applicant_type);
  const { definitions, properties } = schema;
  const transformedProperties: Record<string, FormSchema> = {};

  const fixedFormData = fixDanglingArrays(formData, schema);

  // Add _step property to each form step
  if (properties) {
    Object.entries(properties).forEach(([key, value]) => {
      transformedProperties[key] = { ...(value as RJSFSchema), _step: key };
    });
  }

  // Add _isSection property to each form section
  if (definitions) {
    Object.entries(definitions).forEach(([key, definitionValue]) => {
      if (key.charAt(0) !== '_') {
        const sectionProperties = (definitionValue as RJSFSchema).properties as Record<string, JSONSchema7Definition>;
        Object.entries(sectionProperties).forEach(([, subValue]) => {
          const section = subValue as FormSchema | undefined;
          if (section?.type === 'object') {
            section._isSection = true;
          }
        });
      }
    });
  }

  return { ...data, formData: fixedFormData, schema: { ...schema, properties: transformedProperties }, ui_schema };
};

/**
 * Wrapper for RJSF form.
 *
 * @typedef {object} FormWrapperProps
 * @prop {string} applicationTypeId
 *
 * @param {FormWrapperProps} props - JSX props
 * @return {JSX.Element} - RJSF form
 */
export const FormWrapper = ({
  applicationTypeId,
  formIdentifier,
  data,
  token,
}: {
  applicationTypeId: string;
  formIdentifier: string;
  data: FormResponseData;
  token: string;
}) => {
  const store = useStore();
  const initializeForm = useSetAtom(initializeFormAtom);
  const pushNotification = useSetAtom(pushNotificationAtom);
  const readApplicationNumber = useAtomCallback(useCallback((get) => get(getApplicationNumberAtom), []));
  const readSubmitStatus = useAtomCallback(useCallback((get) => get(getSubmitStatusAtom), []));
  const transformedData = transformData({
    ...data,
    // Saved applications nest the form data one level deeper.
    form_data: data.form_data?.form_data ? (data.form_data.form_data as RJSFFormData) : data.form_data,
  });
  const translatedData = useTranslateData(transformedData);
  const setAvus2Data = useSetAtom(avus2DataAtom);
  const setIsSubmitting = useSetAtom(isBeingSubmittedAtom);

  discardStaleSession(translatedData.applicationNumber, data?.last_changed);
  initializeForm(translatedData);

  const excludedFields = Array.from(findFieldsWithOption(translatedData.ui_schema, 'misc:exclude-from-submit'));

  const { currentLanguage } = drupalSettings.path;

  // Log a request that did not go through.
  const handleRequestError = (error: unknown): null => {
    captureException(error);
    return null;
  };

  /**
   * Show an error notification for a failed request.
   *
   * @param {Response|null} response - The failed response, null if the request did not go through
   * @param {string} actionType - The action that failed
   */
  const handleResponseError = async (response: Response | null, actionType: 'submit' | 'draft'): Promise<void> => {
    const json = await response?.json().catch(() => null);
    let error = json?.error;

    if (!error && response) {
      captureException(new Error('Unexpected backend error while submitting.'));
    }

    if (!error && response?.status === 403) {
      error = Drupal.t(
        'Your session has expired. Reload the page and log in again in this same browser tab to continue filling in the application.',
        {},
        { context: 'Grants application: Submit' },
      );
    } else if (!error) {
      error = Drupal.t(
        'Something went wrong. Please try again in a moment.',
        {},
        { context: 'Grants application: Submit' },
      );
    }

    const label =
      actionType === 'submit'
        ? Drupal.t('Application could not be submitted.', {}, { context: 'Grants application: Submit' })
        : Drupal.t('Application could not be saved as draft.', {}, { context: 'Grants application: Draft' });

    pushNotification({
      autoClose: false,
      children: <div>{Array.isArray(error) ? error.join('\n') : error}</div>,
      label,
      type: 'error',
    });
  };

  const submitData = async (submittedData: RJSFFormData): Promise<void> => {
    setIsSubmitting(true);

    const cleanedData = stripExcludedFields(submittedData, excludedFields);

    const response = await fetch(
      `/${currentLanguage}/applications/${formIdentifier}/application/${readApplicationNumber()}`,
      {
        body: JSON.stringify({
          application_number: readApplicationNumber() || '',
          application_type_id: applicationTypeId,
          attachments: Array.from(getAttachments(cleanedData)),
          form_data: cleanedData,
          langcode: 'en',
        }),
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        // Submitted is fine if there is an error event on the ATV-document
        method:
          readSubmitStatus() === SubmitStates.DRAFT || readSubmitStatus() === SubmitStates.SUBMITTED ? 'POST' : 'PATCH',
      },
    ).catch(handleRequestError);

    if (!response?.ok) {
      await handleResponseError(response, 'submit');
      setIsSubmitting(false);
      return;
    }

    const json = await response.json();
    const { redirect_url } = json;

    window.location.href = redirect_url;
  };

  const formDataAtom = createFormDataAtom(translatedData.applicationNumber, translatedData.formData);
  store.set(formDataAtomRef, formDataAtom);

  if (translatedData.status !== SubmitStates.DRAFT) {
    // Submitted applications carry the case data from Avus2 in their form data.
    const { attachmentsInfo, statusUpdates, events, messages } = translatedData.form_data as Avus2Data;

    setAvus2Data({ attachmentsInfo, statusUpdates, events, messages });
  }

  const patchDraft = (submittedData: RJSFFormData, query = ''): Promise<Response | null> => {
    const cleanedData = stripExcludedFields(submittedData, excludedFields);
    const url = `/${currentLanguage}/applications/${formIdentifier}/${readApplicationNumber()}${query}`;

    return fetch(url, {
      body: JSON.stringify({
        application_number: readApplicationNumber() || '',
        application_type_id: applicationTypeId,
        attachments: Array.from(getAttachments(cleanedData)),
        form_data: cleanedData,
        langcode: 'en',
      }),
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
      method: 'PATCH',
    }).catch(handleRequestError);
  };

  const saveDraft = async (submittedData: RJSFFormData): Promise<boolean> => {
    const response = await patchDraft(submittedData);

    if (!response?.ok) {
      await handleResponseError(response, 'draft');
      return false;
    }

    const redirectUrl = drupalSettings.grants_react_form.list_view_path;
    window.location.href = redirectUrl;
    return true;
  };

  // Save the draft when the autologout dialog opens.
  useEffect(() => {
    const autosaveDraft = async (event: Event) => {
      const dialog = event.target as HTMLElement;

      if (
        dialog.id !== 'autologout-confirm' ||
        !isDraft() ||
        readSubmitStatus() !== SubmitStates.DRAFT ||
        store.get(isReadOnlyAtom)
      ) {
        return;
      }

      const message = document.createElement('p');
      message.setAttribute('role', 'status');
      message.textContent = Drupal.t(
        'Your application has not been submitted.',
        {},
        { context: 'Grants application: Draft' },
      );
      dialog.append(message);

      // Skip saving when this tab has no edits.
      const hasEdits = store.get(liveFormDataAtom) || sessionStorage.getItem(readApplicationNumber());
      if (!hasEdits) {
        return;
      }

      const response = await patchDraft(store.get(liveFormDataAtom) ?? store.get(getFormDataAtom), '?autosave=1');
      message.textContent = response?.ok
        ? Drupal.t(
            'Your application has been saved as a draft, but it has not been submitted.',
            {},
            { context: 'Grants application: Draft' },
          )
        : Drupal.t(
            'Your application could not be saved as a draft and it has not been submitted.',
            {},
            { context: 'Grants application: Draft' },
          );
    };

    window.addEventListener('dialog:aftercreate', autosaveDraft);
    return () => window.removeEventListener('dialog:aftercreate', autosaveDraft);
  }, []);

  return (
    <RJSFFormContainer
      formDataAtom={formDataAtom}
      saveDraft={saveDraft}
      schema={translatedData.schema}
      submitData={submitData}
      uiSchema={translatedData.ui_schema}
    />
  );
};

export default FormWrapper;

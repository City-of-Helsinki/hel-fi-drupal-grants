import Form, { getDefaultRegistry, type IChangeEvent } from '@rjsf/core';
import type {
  CustomValidator,
  ErrorTransformer,
  RegistryWidgetsType,
  RJSFSchema,
  RJSFValidationError,
  UiSchema,
} from '@rjsf/utils';
import { customizeValidator } from '@rjsf/validator-ajv8';
import { Notification, NotificationSize } from 'hds-react';
import { useAtomValue, useSetAtom, type WritableAtom } from 'jotai';
import { useAtomCallback } from 'jotai/utils';
import type { FocusEvent, FormEvent, ReactNode } from 'react';
import { createRef, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorsList } from '../components/ErrorsList';
import { ActingYear } from '../components/Fields/ActingYear';
import { ComputedSum } from '../components/Fields/ComputedSum';
import { GrantDurationRadio } from '../components/Fields/GrantDurationRadio';
import { SubventionTable } from '../components/Fields/SubventionTable';
import { SumMatchStatus } from '../components/Fields/SumMatchStatus';
import { TextParagraph } from '../components/Fields/TextParagraph';
import { FileInput } from '../components/FileInput';
import {
  DESCRIPTION_REQUIRED_ERROR,
  FileRepeater,
  type FileRepeaterRow,
  isMissingDescription,
} from '../components/FileRepeater';
import { FormActions } from '../components/FormActions/FormActions';
import { FormSummary } from '../components/FormSummary';
import {
  AddressSelect,
  BankAccountSelect,
  CheckboxWidget,
  CommunityOfficialsSelect,
  DateWidget,
  RadioWidget,
  SelectWidget,
  TextArea,
  TextInput,
} from '../components/Input';
import { Stepper } from '../components/Stepper';
import { ArrayFieldTemplate, FieldTemplate, ObjectFieldTemplate, RemoveButtonTemplate } from '../components/Templates';
import { Terms } from '../components/Terms';
import { InvalidSchemaError } from '../errors/InvalidSchemaError';
import { useDebounceCallback } from '../hooks/useDebounceCallback';
import { localizeErrors } from '../localizeErrors';
import {
  getCurrentStepAtom,
  getDescriptionRequiredFieldsAtom,
  getRequiredFileFieldsAtom,
  getStepsAtom,
  getSubventionFieldsAtom,
  getSumMatchRulesAtom,
  getValidationCutoffAtom,
  isEmptyPreviewAtom,
  isReadOnlyAtom,
  liveFormDataAtom,
  raiseValidationCutoffAtom,
  setErrorsAtom,
  setStepAtom,
  setSumMatchStateAtom,
} from '../store';
import type { SumMatchRule } from '../types/Data';
import type { RJSFFormData } from '../types/RJSFFormData';
import {
  expandConditionalRequiredErrors,
  focusError,
  getSumMatchState,
  hasSumMatchValuesOnBothSides,
  isDraft,
  keyErrorsByStep,
  pathToElementId,
} from '../utils';
import { StaticStepsContainer } from './StaticStepsContainer';

const widgets: RegistryWidgetsType = {
  address: AddressSelect,
  bank_account: BankAccountSelect,
  community_officials: CommunityOfficialsSelect,
  DateWidget,
  EmailWidget: TextInput,
  RadioWidget,
  SelectWidget,
  TextareaWidget: TextArea,
  TextWidget: TextInput,
  CheckboxWidget,
};

const SubmitButton = () => null;
const MoveDownButton = () => null;
const MoveUpButton = () => null;
const FieldErrorTemplate = () => null;

/**
 * Container for the RJSF form.
 *
 * @typedef {object} RJSFFormContainerProps
 * @prop {object} initialFormData - The initial data for the form.
 * @prop {object} schema - The schema for the form.
 * @prop {function} submitData - The function to call when the form is submitted.
 * @prop {object} uiSchema - The uiSchema for the form.
 *
 * @param {RJSFFormContainerProps} props - JSX props
 * @return {JSX.Element} - Element that renders
 */
export const RJSFFormContainer = ({
  formDataAtom,
  saveDraft,
  schema,
  submitData,
  uiSchema,
}: {
  formDataAtom: WritableAtom<RJSFFormData, [update: unknown], RJSFFormData>;
  saveDraft: (data: RJSFFormData) => Promise<void>;
  schema: RJSFSchema;
  submitData: (data: IChangeEvent) => void;
  uiSchema: UiSchema;
}) => {
  const { t } = useTranslation();
  const [invalidSchemaError, setInvalidSchemaError] = useState<InvalidSchemaError | null>(null);

  useEffect(() => {
    if (!drupalSettings.grants_react_form.use_print) {
      return;
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.print();
        setTimeout(() => window.history.back(), 500);
      });
    });
  }, []);
  const subventionFields = useAtomValue(getSubventionFieldsAtom);
  const requiredFileFields = useAtomValue(getRequiredFileFieldsAtom);
  const descriptionRequiredFields = useAtomValue(getDescriptionRequiredFieldsAtom);
  const sumMatchRules = useAtomValue(getSumMatchRulesAtom);
  const setFormData = useSetAtom(formDataAtom);
  const steps = useAtomValue(getStepsAtom);
  const setStep = useSetAtom(setStepAtom);
  const raiseValidationCutoff = useSetAtom(raiseValidationCutoffAtom);
  const readOnly = useAtomValue(isReadOnlyAtom);
  const formRef = createRef<Form>();
  // Validation on load shows errors without moving focus to them.
  const skipErrorFocusRef = useRef(false);
  const readCurrentStep = useAtomCallback(useCallback((get) => get(getCurrentStepAtom), []));
  const readValidationCutoff = useAtomCallback(useCallback((get) => get(getValidationCutoffAtom), []));
  const readFormData = useAtomCallback(useCallback((get) => get(formDataAtom), [formDataAtom]));
  const setErrors = useSetAtom(setErrorsAtom);
  const setLiveFormData = useSetAtom(liveFormDataAtom);
  const setSumMatchState = useSetAtom(setSumMatchStateAtom);
  const isEmptyPreview = useAtomValue(isEmptyPreviewAtom);

  const browserCacheData = useDebounceCallback((data: IChangeEvent) => {
    setFormData(data.formData);
  }, 2000);

  // Restore errors on visited pages
  useEffect(() => {
    if (readOnly || drupalSettings.grants_react_form.use_preview || readValidationCutoff() < 0) {
      return;
    }

    skipErrorFocusRef.current = true;
    if (formRef.current?.validateForm()) {
      skipErrorFocusRef.current = false;
    }
  }, []);

  if (invalidSchemaError) {
    throw invalidSchemaError;
  }

  if (drupalSettings.grants_react_form.use_preview) {
    setStep(steps.size - 2);
    raiseValidationCutoff(steps.size - 3);
  }

  /**
   * React to errors in the form.
   *
   * @param {array} errors - RJSF validation errors
   * @return {void}
   */
  const onError = (errors: RJSFValidationError[]) => {
    if (skipErrorFocusRef.current) {
      skipErrorFocusRef.current = false;
      return;
    }

    const keyedErrors = keyErrorsByStep(errors, steps);
    const [currentStepIndex] = readCurrentStep();

    const currentPageErrors = keyedErrors.filter(([index]) => index === currentStepIndex);
    const form = formRef.current?.formElement.current as HTMLFormElement | null | undefined;

    // Focus the first error that has a focusable element.
    currentPageErrors.some(([, error]) => focusError(form, error));
  };

  /**
   * Function that can be called to imperatively validate the form.
   *
   * @return {object} - validation result
   */
  const validatePartialForm = () => {
    const data = formRef.current?.state.formData;
    formRef.current?.validateForm();

    return formRef.current?.validate(data);
  };

  const filterErrorsByValidationCutoff = (errors: [number, RJSFValidationError][]) => {
    const validationCutoff = readValidationCutoff();

    return errors.filter(([index]) => index <= validationCutoff).map(([, error]) => error);
  };

  /**
   * Transforms RJSF-generated errors.
   *
   * @param {array} errors - RJSF validation errors
   * @return {array} - modified and filtered errors
   */
  const transformErrors: ErrorTransformer = (errors) => {
    if (Array.isArray(errors) && errors[0]?.stack.includes('schema is invalid')) {
      setInvalidSchemaError(new InvalidSchemaError(errors[0].stack));
      return [];
    }

    const patternFailures = new Set(errors.filter((error) => error.name === 'pattern').map((error) => error.property));

    const prefilteredErrors = errors.filter(
      (error) =>
        error.params?.type !== 'null' &&
        error.name !== 'if' &&
        !(['format', 'maxLength'].includes(error.name ?? '') && patternFailures.has(error.property)),
    );

    // Expand section-level required errors to field-level errors so fields inside
    // conditionally-required allOf/then sections display red borders when absent.
    const expandedErrors = expandConditionalRequiredErrors(prefilteredErrors, schema, formRef.current?.state?.formData);

    const errorsToShow = filterErrorsByValidationCutoff(keyErrorsByStep(expandedErrors, steps));
    setErrors(errorsToShow);

    return errorsToShow;
  };

  /**
   * Custom validation rules for RJSF form.
   *
   * @param {object} formData - Form data
   * @param {object} errors - Form errors
   * @param {object} _uiSchema - Form Ui Schema
   *
   * @return {object} - Form errors
   */
  const customValidate: CustomValidator = (formData, errors, _uiSchema) => {
    const newErrors: RJSFValidationError[] = [];
    const validationCutoff = readValidationCutoff();
    const getStepIndex = (path: string) =>
      Array.from(steps).find(([, step]) => step.id === path.split('.')[0])?.[0] ?? 0;

    subventionFields.forEach((field) => {
      const values = field.split('.').reduce((acc: RJSFFormData, curr) => acc?.[curr], formData) as
        | Record<string, [unknown, { value: unknown }]>
        | undefined;
      const _field = field.split('.').reduce((acc: RJSFFormData, curr) => acc?.[curr], errors) as
        | { addError: (msg: string) => void }
        | undefined;
      const hasValues = values
        ? Object.entries(values).reduce((acc, [, curr]) => {
            const value = curr?.[1]?.value?.toString().trim();
            return acc || (!!value && value !== '0' && value !== '0,0' && value !== '0,00');
          }, false)
        : false;

      if (_field && !hasValues) {
        if (getStepIndex(field) <= validationCutoff) {
          _field.addError(t('subvention.greater_than_zero'));
        }
        newErrors.push({
          property: `.${field}`,
          message: t('subvention.greater_than_zero'),
          schemaPath: `.${field}`,
          stack: `.${field} ${t('subvention.greater_than_zero')}`,
        });
      }
    });

    requiredFileFields.forEach((field) => {
      const fileData = field.split('.').reduce((acc: RJSFFormData, curr) => acc?.[curr], formData);
      const isFulfilled =
        fileData?.fileName ||
        fileData?.isDeliveredLater ||
        fileData?.isIncludedInOtherFile ||
        (Array.isArray(fileData?.files) && fileData.files.some((file: RJSFFormData) => file?.fileName));

      if (!isFulfilled) {
        newErrors.push({
          property: `.${field}`,
          message: t('file.required'),
          schemaPath: `.${field}`,
          stack: `.${field} ${t('file.required')}`,
        });

        // Only show inline error on the field itself if its step is validated
        if (getStepIndex(field) <= validationCutoff) {
          const _field = field.split('.').reduce((acc: RJSFFormData, curr) => acc?.[curr], errors) as
            | { addError: (msg: string) => void }
            | undefined;
          _field?.addError(t('file.required'));
        }
      }
    });

    descriptionRequiredFields.forEach((field) => {
      const fileData = field.split('.').reduce((acc: RJSFFormData, curr) => acc?.[curr], formData);
      const files: FileRepeaterRow[] = Array.isArray(fileData?.files) ? fileData.files : [];

      if (!files.some(isMissingDescription)) {
        return;
      }

      const message = t(DESCRIPTION_REQUIRED_ERROR);
      newErrors.push({
        property: `.${field}`,
        message,
        schemaPath: `.${field}`,
        stack: `.${field} ${message}`,
      });

      if (getStepIndex(field) <= validationCutoff) {
        const _field = field.split('.').reduce((acc: RJSFFormData, curr) => acc?.[curr], errors) as
          | { addError: (msg: string) => void }
          | undefined;
        _field?.addError(message);
      }
    });

    sumMatchRules.forEach((rule) => {
      // Steps that aren't validated yet keep their neutral state.
      if (getStepIndex(rule.path) > validationCutoff) {
        return;
      }

      const state = getSumMatchState(formData, rule, t);
      setSumMatchState(rule.path, state);

      if (state?.status !== 'mismatch') {
        return;
      }

      // The error list at the top of the form uses the shorter summary if any.
      const summary = state.summary ?? state.message;
      newErrors.push({
        property: `.${rule.path}`,
        message: summary,
        schemaPath: `.${rule.path}`,
        stack: `.${rule.path} ${summary}`,
      });

      // The error handler only has nodes for paths present in form data, and
      // the field showing the rule's status has no data of its own.
      // biome-ignore lint/suspicious/noExplicitAny: RJSF error handler is untyped
      const node = rule.path.split('.').reduce((acc: any, key) => {
        acc[key] ??= {};
        return acc[key];
      }, errors);

      if (typeof node.addError === 'function') {
        node.addError(state.message);
      } else {
        node.__errors = [...(node.__errors ?? []), state.message];
      }
    });

    const errorsToShow = filterErrorsByValidationCutoff(keyErrorsByStep(newErrors, steps));
    setErrors(errorsToShow, true);

    return errors;
  };

  /**
   * Validate sum match rules when focus leaves one of the compared groups.
   *
   * A group is the fieldset around the rule's fields. Validation only happens
   * once both groups have values, so incomplete input isn't flagged.
   *
   * @param {FocusEvent} event - The focusout event
   */
  const validateSumMatchOnBlur = (event: FocusEvent<HTMLDivElement>) => {
    const form = formRef.current?.formElement.current as HTMLFormElement | null | undefined;
    const data = formRef.current?.state.formData;

    if (!form || !data || !sumMatchRules.length) {
      return;
    }

    const getGroup = (fields: string[]) => {
      const element = fields.length ? form.querySelector(`[id="${pathToElementId(fields[0])}"]`) : null;
      return element?.closest('fieldset') ?? element;
    };
    const next = event.relatedTarget as Node | null;

    sumMatchRules.forEach((rule: SumMatchRule) => {
      const leftGroup = [getGroup(rule.fields), getGroup(rule.compareTo)].some(
        (group) => group?.contains(event.target) && !group.contains(next),
      );

      if (!leftGroup) {
        return;
      }

      setSumMatchState(
        rule.path,
        hasSumMatchValuesOnBothSides(data, rule) ? getSumMatchState(data, rule, t) : undefined,
      );
    });
  };

  const getFormTopArea = () => {
    const components: ReactNode[] = [];

    if (isEmptyPreview) {
      components.push(
        <Notification
          className='hdbt-form--notification empty-preview-notification'
          key='preview-notification'
          label={Drupal.t('Preview mode', {}, { context: 'Print grants form' })}
          size={NotificationSize.Small}
          type='alert'
        >
          {Drupal.t(
            'This printout is only for previewing the application and cannot be used when applying for a grant',
            {},
            { context: 'Print grants form' },
          )}
        </Notification>,
      );
    }

    if (!isDraft()) {
      components.push(<FormSummary key='summary' />);
    }

    if (!readOnly && !isEmptyPreview) {
      components.push(<StaticStepsContainer key='static-steps' formDataAtom={formDataAtom} schema={schema} />);
    }

    return components;
  };

  return (
    <>
      {!readOnly && (
        <>
          <ErrorsList />
          <Stepper formRef={formRef} />
        </>
      )}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Only listens to focus leaving the fields inside. */}
      <div className='form-wrapper' onBlur={validateSumMatchOnBlur}>
        {getFormTopArea()}
        <Form
          className='grants-form'
          customValidate={customValidate}
          experimental_defaultFormStateBehavior={{ allOf: 'populateDefaults' }}
          fields={{
            ...getDefaultRegistry().fields,
            actingYear: ActingYear,
            atvFile: FileInput,
            atvFileRepeater: FileRepeater,
            grantDuration: GrantDurationRadio,
            subventionTable: SubventionTable,
            computedSum: ComputedSum,
            sumMatchStatus: SumMatchStatus,
            textParagraph: TextParagraph,
          }}
          formData={readFormData() || {}}
          liveValidate={false}
          method='POST'
          noHtml5Validate
          onChange={(data) => {
            setLiveFormData(data.formData);
            browserCacheData(data);
          }}
          onError={onError}
          onSubmit={async (data, event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();

            if (readCurrentStep()[1].id !== 'preview') {
              return;
            }

            const passes = formRef.current?.validateForm();

            if (passes) {
              submitData(data.formData);
            }
          }}
          readonly={readOnly && !isEmptyPreview}
          ref={formRef}
          schema={schema}
          showErrorList={false}
          templates={{
            ArrayFieldTemplate,
            ButtonTemplates: {
              RemoveButton: RemoveButtonTemplate,
              SubmitButton,
              MoveDownButton,
              MoveUpButton,
            },
            FieldErrorTemplate,
            FieldTemplate,
            ObjectFieldTemplate,
          }}
          transformErrors={transformErrors}
          uiSchema={{ ...uiSchema, 'ui:globalOptions': { label: false } }}
          validator={customizeValidator(
            {
              ajvOptionsOverrides: { allErrors: true, coerceTypes: false },
              customFormats: {
                'decimal-number': /^-?[0-9]+(,[0-9]+)?$/,
                year: /^[0-9]{4}$/,
                'postal-code': /^[0-9]{5}$/,
              },
            },
            localizeErrors,
          )}
          widgets={widgets}
        >
          {!drupalSettings.grants_react_form.use_preview && !isEmptyPreview && (
            <>
              <Terms />
              <FormActions saveDraft={() => saveDraft(readFormData())} validatePartialForm={validatePartialForm} />
            </>
          )}
        </Form>
      </div>
    </>
  );
};

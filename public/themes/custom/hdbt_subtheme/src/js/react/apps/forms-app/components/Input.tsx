import type { RJSFSchema, UiSchema, WidgetProps } from '@rjsf/utils';
import {
  Checkbox,
  DateInput,
  Fieldset,
  TextArea as HDSTextArea,
  TextInput as HDSTextInput,
  Notification,
  type Option,
  RadioButton,
  Select,
} from 'hds-react';
import { useAtomValue } from 'jotai';
import { useAtomCallback } from 'jotai/utils';
import { type ChangeEvent, type ComponentPropsWithRef, type FocusEvent, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { defaultCheckboxStyle } from '@/react/common/constants/checkboxStyle';
import { defaultDatePickerStyle } from '@/react/common/constants/datePickerStyle';
import { defaultRadioButtonStyle } from '@/react/common/constants/radioButtonStyle';
import { defaultMultiSelectTheme, defaultSelectTheme } from '@/react/common/constants/selectTheme';
import { getCurrentLanguage } from '@/react/common/helpers/GetCurrentLanguage';
import { formatHDSDate, formatHTMLDate } from '@/react/common/helpers/dateUtils';
import { htmlToReact } from '@/react/common/helpers/htmlToReact';
import { InfoField } from './ApplicantInfo';
import {
  getAccountsAtom,
  getAddressesAtom,
  getOfficialsAtom,
  getProfileAtom,
  isEmptyPreviewAtom,
  isReadOnlyAtom,
  shouldRenderPreviewAtom,
} from '../store';
import {
  ALLOWED_HTML_TAGS,
  formatErrors,
  getTooltip,
  numberIsTooLarge,
  sanitizeNumericInput,
  sortSelectOptions,
} from '../utils';

export const PreviewInput = ({
  value,
  label,
  uiSchema,
}: {
  value?: string | string[];
  label?: string;
  // biome-ignore lint/suspicious/noExplicitAny: This is the type that RJSF uses
  uiSchema: UiSchema<any, RJSFSchema, any> | undefined;
}) => (
  <>
    {!uiSchema?.['ui:options']?.hideNameFromPrint && (uiSchema?.['ui:options']?.printableName || label) && (
      <span className='grants-form--preview-section__label'>
        {uiSchema?.['ui:options']?.printableName?.toString() ?? label}
      </span>
    )}
    {Array.isArray(value) ? value.join(', ') : (value ?? '-')}
  </>
);

export const TextInput = ({
  id,
  label,
  name,
  onChange,
  rawErrors,
  readonly,
  required,
  schema,
  uiSchema,
  value,
}: WidgetProps) => {
  const shouldRenderPreview = useAtomValue(shouldRenderPreviewAtom);
  const isReadOnly = useAtomValue(isReadOnlyAtom);
  const isDigitString = ['year', 'postal-code'].includes(schema.format ?? '');
  const isNumberInput =
    schema.type === 'number' || schema.type === 'integer' || schema.format === 'decimal-number' || isDigitString;
  const phone = uiSchema?.['misc:phone'] ?? false;

  if (shouldRenderPreview) {
    return <PreviewInput value={value} label={label} uiSchema={uiSchema} />;
  }

  const getMaxWidth = () => {
    switch (uiSchema?.['misc:variant']) {
      case 'width-s':
        return 'var(--forms-app-element-width--input-small)';
      case 'width-m':
        return 'var(--forms-app-element-width--input-medium)';
      case 'width-l':
        return 'var(--forms-app-element-width--input-large)';
      case 'width-xl':
        return 'var(--forms-app-element-width--input-xl)';
      case 'width-xxl':
        return 'var(--forms-app-element-width--input-xxl)';
      default:
        return 'auto';
    }
  };

  if (isNumberInput) {
    const wholeNumber = schema.type === 'integer' || isDigitString;
    const sanitizationType = wholeNumber ? 'integer' : 'decimal-number';

    return (
      <HDSTextInput
        {...({
          disabled: readonly || isReadOnly,
          errorText: formatErrors(rawErrors),
          hideLabel: false,
          id,
          inputMode: wholeNumber ? 'numeric' : 'decimal',
          invalid: Boolean(rawErrors?.length),
          label,
          maxLength: schema.maxLength,
          name,
          onBlur: () => null,
          onChange: (event: ChangeEvent<HTMLInputElement>) => {
            const nativeEvent: InputEvent = event.nativeEvent as InputEvent;
            const lastInput = nativeEvent.data ?? '';
            const sanitized = sanitizeNumericInput(event.target.value, sanitizationType, lastInput);
            if (numberIsTooLarge(sanitized)) return;
            onChange(sanitized === '' ? undefined : sanitized);
          },
          onFocus: (event: FocusEvent<HTMLInputElement>) => {
            if (event.target.value === '0') {
              event.target.select();
            }
          },
          required,
          style: { maxWidth: getMaxWidth() },
          tooltip: getTooltip(uiSchema),
          value: value ?? '',
        } as ComponentPropsWithRef<typeof HDSTextInput>)}
      />
    );
  }

  const maxLength = schema.maxLength;
  const showCounter = Boolean(maxLength) && schema.format !== 'email';

  return (
    <HDSTextInput
      {...({
        errorText: formatErrors(rawErrors),
        disabled: readonly || isReadOnly,
        helperText: showCounter ? `${(value as string)?.length || 0}/${maxLength}` : undefined,
        hideLabel: false,
        id,
        invalid: Boolean(rawErrors?.length),
        label,
        maxLength,
        name,
        onBlur: () => null,
        onChange: (event: ChangeEvent<HTMLInputElement>) => {
          const value = phone ? sanitizeNumericInput(event.target.value, 'phone') : event.target.value;
          onChange(value === '' ? undefined : value);
        },
        onFocus: () => null,
        required,
        style: { maxWidth: getMaxWidth() },
        tooltip: getTooltip(uiSchema),
        value: value ?? '',
      } as ComponentPropsWithRef<typeof HDSTextInput>)}
    />
  );
};

export const TextArea = ({
  id,
  label,
  name,
  onChange,
  rawErrors,
  readonly,
  required,
  value,
  uiSchema,
  schema,
}: WidgetProps) => {
  const readGrantsProfile = useAtomCallback(useCallback((get) => get(getProfileAtom), []));
  const shouldRenderPreview = useAtomValue(shouldRenderPreviewAtom);
  const isReadOnly = useAtomValue(isReadOnlyAtom);

  const getDefaultValue = () => {
    if (!uiSchema?.['misc:profilePrefill']) {
      return;
    }
    const grantsProfile = readGrantsProfile();
    return grantsProfile?.[uiSchema?.['misc:profilePrefill'] as keyof typeof grantsProfile] ?? undefined;
  };

  const defaultValue = getDefaultValue();
  const maxLength = schema.maxLength ?? 5000;

  useEffect(() => {
    if (!value && defaultValue) {
      onChange(defaultValue);
    }
  }, [value, defaultValue, onChange]);

  if (shouldRenderPreview) {
    return <PreviewInput value={value} label={label} uiSchema={uiSchema} />;
  }

  return (
    <>
      {schema.description && (
        <div className='hdbt-form--description'>{htmlToReact(schema.description, ALLOWED_HTML_TAGS)}</div>
      )}
      <HDSTextArea
        {...({
          disabled: readonly || isReadOnly,
          errorText: formatErrors(rawErrors),
          helperText: `${value?.length || 0}/${maxLength}`,
          hideLabel: false,
          id,
          invalid: Boolean(rawErrors?.length),
          label,
          maxLength,
          name,
          onBlur: () => null,
          onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
            const val = event.target.value;
            onChange(val === '' ? undefined : val);
          },
          onFocus: () => null,
          required,
          tooltip: getTooltip(uiSchema),
          value: value ?? '',
        } as unknown as ComponentPropsWithRef<typeof HDSTextArea>)}
      />
    </>
  );
};

type SelectWidgetProps = WidgetProps & { assistive?: string };

export const SelectWidget = ({
  assistive,
  id,
  label,
  multiple,
  onChange,
  options,
  rawErrors,
  readonly,
  required,
  value,
  uiSchema,
}: SelectWidgetProps) => {
  const { t } = useTranslation();
  const shouldRenderPreview = useAtomValue(shouldRenderPreviewAtom);
  const isReadOnly = useAtomValue(isReadOnlyAtom);

  if (shouldRenderPreview) {
    const getOptionLabel = (item: unknown) =>
      options.enumOptions?.find((option) => String(option.value) === String(item))?.label ?? String(item);

    const getRenderedValue = () => {
      if (Array.isArray(value)) {
        return value.length ? value.map(getOptionLabel) : undefined;
      }

      return value === undefined || value === null ? undefined : getOptionLabel(value);
    };

    return <PreviewInput value={getRenderedValue()} label={label} uiSchema={uiSchema} />;
  }

  // ui:options.sortOptions sorts the options by their translated label, with
  // the values in ui:options.sortLast kept at the end.
  const { sortOptions, sortLast } = uiSchema?.['ui:options'] ?? {};
  const selectOptions = sortOptions
    ? sortSelectOptions(
        options?.enumOptions ?? [],
        drupalSettings.path.currentLanguage,
        Array.isArray(sortLast) ? sortLast : [],
      )
    : (options?.enumOptions ?? []);

  return (
    <Select
      className='hdbt-form--select'
      clearable={multiple}
      disabled={readonly || isReadOnly}
      id={id}
      invalid={Boolean(rawErrors?.length)}
      multiSelect={multiple}
      noTags
      onBlur={() => null}
      onChange={(newValue: Option[]) => {
        if (!newValue.length) {
          onChange(undefined);
          return;
        }
        if (multiple) {
          onChange(newValue.map((option: Option) => option.value));
          return;
        }

        onChange(newValue[0].value);
      }}
      onFocus={() => null}
      options={selectOptions}
      required={required}
      texts={{
        assistive,
        error: rawErrors ? formatErrors(rawErrors) : undefined,
        label: label ?? '',
        language: getCurrentLanguage(drupalSettings.path.currentLanguage),
        placeholder: t('select.placeholder'),
      }}
      theme={multiple ? defaultMultiSelectTheme : defaultSelectTheme}
      tooltip={getTooltip(uiSchema)}
      value={value}
    />
  );
};

export const AddressSelect = (props: WidgetProps) => {
  const addresses = useAtomValue(getAddressesAtom);
  const shouldRenderPreview = useAtomValue(shouldRenderPreviewAtom);

  if (shouldRenderPreview) {
    const full = addresses?.find((a) => a.street === props.value);
    const displayValue = full ? [full.street, full.postCode, full.city].filter(Boolean).join(', ') : props.value;
    return <PreviewInput value={displayValue} label={props.label} uiSchema={props.uiSchema} />;
  }

  const options = addresses?.length
    ? Object.assign(addresses.map(({ street }) => ({ label: street, value: street })))
    : [];

  return <SelectWidget {...{ ...props, options: { enumOptions: options } }} />;
};

export const BankAccountSelect = (props: WidgetProps) => {
  const accounts = useAtomValue(getAccountsAtom);
  const options = accounts?.length
    ? Object.assign(accounts.map(({ bankAccount }) => ({ label: bankAccount, value: bankAccount })))
    : [];

  return <SelectWidget {...{ ...props, options: { enumOptions: options } }} />;
};

const roleMap = new Map([
  [1, Drupal.t('Chairperson', {}, { context: 'grants_profile' })],
  [2, Drupal.t('Contact person', {}, { context: 'grants_profile' })],
  [3, Drupal.t('Other', {}, { context: 'grants_profile' })],
  [4, Drupal.t('Treasurer', {}, { context: 'grants_profile' })],
  [5, Drupal.t('Auditor', {}, { context: 'grants_profile' })],
  [7, Drupal.t('Secretary', {}, { context: 'grants_profile' })],
  [8, Drupal.t('Deputy chairperson', {}, { context: 'grants_profile' })],
  [9, Drupal.t('Chief executive officer', {}, { context: 'grants_profile' })],
  [10, Drupal.t('Producer', {}, { context: 'grants_profile' })],
  [11, Drupal.t('Responsible person', {}, { context: 'grants_profile' })],
  [12, Drupal.t('Executive director', {}, { context: 'grants_profile' })],
]);

/**
 * Get translated string for community official role.
 *
 * @param {number} roleId - Role id
 *
 * @return {string|undefined} - Role name or undefined
 */
const getCommunityOfficialRole = (roleId: number | string) => roleMap.get(Number(roleId));

export const CommunityOfficialsSelect = ({ label, value, uiSchema, ...rest }: WidgetProps) => {
  const shouldRenderPreview = useAtomValue(shouldRenderPreviewAtom);
  const officials = useAtomValue(getOfficialsAtom);
  const options = officials?.length
    ? Object.assign(
        officials.map(({ name, role, official_id }) => ({
          label: `${name} (${getCommunityOfficialRole(role)})`,
          value: official_id,
        })),
      )
    : [];

  const formatOfficial = (id: string | number) => {
    const official = officials?.find(({ official_id: officialId }) => officialId === id);

    if (!official) {
      return '';
    }

    const { email, name, phone, role } = official;

    return `${getCommunityOfficialRole(role)}: ${name} (${email}, ${phone})`;
  };

  const formatPreviewValue = () => {
    if (Array.isArray(value)) {
      return value.map((official_id) => formatOfficial(official_id));
    }

    return formatOfficial(value);
  };

  if (shouldRenderPreview) {
    return <PreviewInput value={formatPreviewValue()} label={label} uiSchema={uiSchema} />;
  }

  const selectProps: SelectWidgetProps = { label, value, uiSchema, ...rest, options: { enumOptions: options } };

  if (!options.length) {
    selectProps.assistive = Drupal.t(
      'You do not have any community officials saved in your profile, so you cannot add any to the application.',
      {},
      { context: 'Grants application: Community officials' },
    );
  }

  const selected = officials?.find(({ official_id: officialId }) => officialId === value);

  return (
    <>
      <SelectWidget {...{ ...selectProps }} />
      <div aria-live='polite' className='grants-form--official-details'>
        {selected && (
          <div className='prh-content-block__content-row'>
            <InfoField
              label={Drupal.t('Role', {}, { context: 'grants_profile' })}
              value={getCommunityOfficialRole(selected.role)}
            />
            <InfoField label={Drupal.t('Email', {}, { context: 'Grants application' })} value={selected.email} />
            <InfoField label={Drupal.t('Phone number', {}, { context: 'Grants application' })} value={selected.phone} />
          </div>
        )}
      </div>
    </>
  );
};

export const RadioWidget = ({
  id,
  label,
  onChange,
  options,
  rawErrors,
  required,
  value,
  uiSchema,
  schema,
}: WidgetProps) => {
  const { t } = useTranslation();
  const shouldRenderPreview = useAtomValue(shouldRenderPreviewAtom);
  const isReadOnly = useAtomValue(isReadOnlyAtom);
  const isEmptyPreview = useAtomValue(isEmptyPreviewAtom);

  if (shouldRenderPreview) {
    const selectedLabel = options?.enumOptions?.find((opt) => opt.value === value)?.label ?? value;
    return <PreviewInput value={selectedLabel} label={label} uiSchema={uiSchema} />;
  }

  const { affirmativeExpands } = uiSchema?.['ui:options'] ?? {};
  return (
    <>
      {affirmativeExpands && (
        <Notification label={t('affirmative_expands')} type='info' className='hdbt-form--notification' />
      )}
      <Fieldset
        heading={`${label}${required ? ' *' : ''}`}
        className='hdbt-form--fieldset'
        tooltip={getTooltip(uiSchema)}
      >
        {schema.description && (
          <div className='hdbt-form--description'>{htmlToReact(schema.description, ALLOWED_HTML_TAGS)}</div>
        )}
        {options?.enumOptions?.map((option) => {
          const optionId = `${id}_${option.value}`;

          return (
            <RadioButton
              checked={option.value === value}
              disabled={isReadOnly && !isEmptyPreview}
              id={optionId}
              key={optionId}
              label={option.label}
              name={optionId}
              onChange={() => onChange(option.value)}
              style={defaultRadioButtonStyle}
              className={`hdbt-form--radiobutton hdbt-form--field--radiobutton--${
                option.value === true ? 'yes' : option.value === false ? 'no' : String(option.value)
              }`}
            />
          );
        })}
        {!!rawErrors?.length && (
          <Notification type='error' className='hdbt-form--notification'>
            {formatErrors(rawErrors)}
          </Notification>
        )}
      </Fieldset>
    </>
  );
};

/**
 * Parse a YYYY-MM-DD form value into a local date.
 *
 * @param {unknown} value - The stored value
 *
 * @return {Date|undefined} - The date, or undefined if the value isn't a valid date
 */
const parseFormDate = (value: unknown): Date | undefined => {
  const match = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (!match) {
    return undefined;
  }

  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);

  return date.getMonth() === month - 1 && date.getDate() === day ? date : undefined;
};

export const DateWidget = ({ id, label, onChange, rawErrors, required, uiSchema, value }: WidgetProps) => {
  const { currentLanguage } = drupalSettings.path;
  const shouldRenderPreview = useAtomValue(shouldRenderPreviewAtom);
  const isReadOnly = useAtomValue(isReadOnlyAtom);
  const [invalidInput, setInvalidInput] = useState<string>();
  const date = parseFormDate(value);

  useEffect(() => {
    if (value && !date) {
      onChange(undefined);
    }
  }, [date, onChange, value]);

  const handleChange = (dateStr: string, dateObject: Date) => {
    const isValid = Boolean(dateStr) && !Number.isNaN(dateObject.getTime());
    setInvalidInput(isValid || !dateStr ? undefined : dateStr);
    onChange(isValid ? formatHTMLDate(dateObject) : undefined);
  };

  const formattedValue = invalidInput ?? (date ? formatHDSDate(date) : undefined);

  if (shouldRenderPreview) {
    return <PreviewInput value={formattedValue} label={label} uiSchema={uiSchema} />;
  }

  return (
    <DateInput
      {...({
        disabled: isReadOnly,
        errorText: formatErrors(rawErrors),
        id,
        invalid: Boolean(rawErrors?.length),
        label,
        language: currentLanguage,
        onChange: handleChange,
        required,
        style: defaultDatePickerStyle,
        tooltip: getTooltip(uiSchema),
        value: formattedValue,
      } as ComponentPropsWithRef<typeof DateInput>)}
    />
  );
};

export const CheckboxWidget = ({ id, label, onChange, rawErrors, required, value, uiSchema }: WidgetProps) => {
  const { t } = useTranslation();
  const shouldRenderPreview = useAtomValue(shouldRenderPreviewAtom);
  const isReadOnly = useAtomValue(isReadOnlyAtom);

  if (shouldRenderPreview) {
    return <PreviewInput value={value ? t('boolean.yes') : t('boolean.no')} label={label} uiSchema={uiSchema} />;
  }

  const checkboxLabel = uiSchema?.['ui:options']?.checkboxLabel?.toString();
  const requiredMark = required ? ' *' : '';

  const checkbox = (
    <Checkbox
      className='hdbt-form--checkbox'
      disabled={isReadOnly}
      errorText={rawErrors?.length ? formatErrors(rawErrors) : undefined}
      id={id}
      label={checkboxLabel ?? `${label ?? ''}${requiredMark}`}
      checked={Boolean(value)}
      onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.checked)}
      style={defaultCheckboxStyle}
    />
  );

  if (!checkboxLabel) {
    return checkbox;
  }

  return (
    <Fieldset heading={`${label ?? ''}${requiredMark}`} className='hdbt-form--fieldset' tooltip={getTooltip(uiSchema)}>
      {checkbox}
    </Fieldset>
  );
};

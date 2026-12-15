import type { FieldProps, RJSFSchema, UiSchema } from '@rjsf/utils';
import { Button, FileInput as HDSFileInput, IconCross, IconPlus, TextInput } from 'hds-react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { secondaryButtonTheme } from '@/react/common/constants/buttonTheme';
import { SubmitStates } from '../enum/SubmitStates';
import {
  formConfigAtom,
  getApplicationNumberAtom,
  isEmptyPreviewAtom,
  pushNotificationAtom,
  shouldRenderPreviewAtom,
} from '../store';
import { formatErrors } from '../utils';
import {
  deleteFile,
  errorMessage,
  getAcceptAttribute,
  getFieldFormats,
  type PersistedFile,
  toPersistedFile,
  uploadFile,
} from './FileInput';
import { PreviewInput } from './Input';

export type FileRepeaterRow = Partial<PersistedFile>;

export type FileRepeaterValue = { files?: FileRepeaterRow[] };

export const DEFAULT_MAX_FILES = 20;

export const DESCRIPTION_MAX_LENGTH = 255;

export const DESCRIPTION_REQUIRED_ERROR = 'file.description_required';

export const getMaxFiles = (uiSchema: UiSchema | undefined): number => {
  const value = Number(uiSchema?.['misc:max-files']);

  return Number.isInteger(value) && value > 0 ? value : DEFAULT_MAX_FILES;
};

/**
 * Get the schema of the description field of a row, if the schema has one.
 */
export const getDescriptionSchema = (schema: RJSFSchema | undefined): RJSFSchema | undefined => {
  const items = (schema?.properties?.files as RJSFSchema | undefined)?.items;
  const description = items && !Array.isArray(items) ? (items as RJSFSchema).properties?.description : undefined;

  return description && typeof description === 'object' ? description : undefined;
};

export const getDescriptionMaxLength = (schema: RJSFSchema | undefined): number => {
  const value = Number(getDescriptionSchema(schema)?.maxLength);

  return Number.isInteger(value) && value > 0 ? value : DESCRIPTION_MAX_LENGTH;
};

export const isMissingDescription = (row: FileRepeaterRow | undefined): boolean =>
  Boolean(row?.fileName) && !row?.description?.trim();

export const withDescription = (row: FileRepeaterRow, description: string): FileRepeaterRow => {
  const { description: _previous, ...rest } = row;
  const trimmed = description.trim();

  return trimmed ? { ...rest, description } : rest;
};

const withoutFile = (row: FileRepeaterRow): FileRepeaterRow =>
  row.description ? { description: row.description } : {};

const fileFromRow = (row: FileRepeaterRow): File[] =>
  row.fileName ? [new File([new Uint8Array(row.size ?? 0)], row.fileName)] : [];

export const FileRepeater = ({
  formData,
  idSchema,
  name,
  onChange,
  rawErrors,
  readonly,
  required,
  schema,
  uiSchema,
}: FieldProps) => {
  const { t } = useTranslation();
  const label = String(uiSchema?.['ui:title'] ?? schema?.title ?? name);
  const [refreshKey, setRefreshKey] = useState(0);
  const shouldRenderPreview = useAtomValue(shouldRenderPreviewAtom);
  const isEmptyPreview = useAtomValue(isEmptyPreviewAtom);
  const applicationNumber = useAtomValue(getApplicationNumberAtom);
  const formConfig = useAtomValue(formConfigAtom);
  const pushNotification = useSetAtom(pushNotificationAtom);
  const token = formConfig?.token ?? '';
  const isDraft = formConfig?.submitState === SubmitStates.DRAFT;
  const fileType = uiSchema?.['misc:file-type'] as number;
  const isRequired = required || Boolean(uiSchema?.['misc:required']);
  const maxFiles = getMaxFiles(uiSchema);
  const descriptionRequired = Boolean(uiSchema?.['misc:description-required']);
  const descriptionMaxLength = getDescriptionMaxLength(schema);
  const descriptionTitle = getDescriptionSchema(schema)?.title;
  const descriptionLabel = descriptionTitle
    ? t(descriptionTitle)
    : Drupal.t('Attachment description', {}, { context: 'grants_attachments' });
  const fieldFormats = getFieldFormats(uiSchema);
  const baseId = idSchema?.$id ?? name;

  const savedRows: FileRepeaterRow[] = (formData as FileRepeaterValue | undefined)?.files ?? [];
  const rows: FileRepeaterRow[] = savedRows.length ? savedRows : [{}];

  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const nextKey = useRef(0);
  const keysRef = useRef<number[]>([]);
  while (keysRef.current.length < rows.length) {
    keysRef.current.push(nextKey.current++);
  }
  keysRef.current.length = rows.length;

  if (shouldRenderPreview) {
    const previewValue = savedRows
      .filter((row) => row.fileName)
      .map((row) => (row.description ? `${row.fileName}: ${row.description}` : String(row.fileName)));

    return <PreviewInput label={label} uiSchema={uiSchema} value={previewValue.length ? previewValue : undefined} />;
  }

  const notifyErrors = (title: string, messages: string[]) => {
    if (!messages.length) {
      return;
    }

    for (const message of messages) {
      pushNotification({ children: <div>{message}</div>, label: title, type: 'error' });
    }
    setRefreshKey((key) => key + 1);
  };

  const save = (nextRows: FileRepeaterRow[]) => {
    onChange({ ...formData, files: nextRows });
  };

  const updateRow = (key: number, update: (row: FileRepeaterRow) => FileRepeaterRow) => {
    const index = keysRef.current.indexOf(key);
    if (index === -1) {
      return;
    }

    save(rowsRef.current.map((row, i) => (i === index ? update(row) : row)));
  };

  const handleFileChange = async (key: number, files: File[]) => {
    const index = keysRef.current.indexOf(key);
    const existing = rowsRef.current[index];

    const deleteError = await deleteFile(applicationNumber, token, existing as PersistedFile);
    if (deleteError) {
      notifyErrors(t('file_removal_failed.title'), [deleteError]);
      return;
    }

    if (!files.length) {
      updateRow(key, withoutFile);
      return;
    }

    try {
      const uploaded = toPersistedFile(await uploadFile(name, applicationNumber, token, files[0], fileType));
      updateRow(key, (row) => ({ ...uploaded, ...(row.description ? { description: row.description } : {}) }));
    } catch (error) {
      // The previous file has already been deleted, so clear it from the row.
      updateRow(key, withoutFile);
      notifyErrors(t('file_upload_failed.title'), [errorMessage(error)]);
    }
  };

  const handleRemoveRow = async (key: number) => {
    const index = keysRef.current.indexOf(key);

    const deleteError = await deleteFile(applicationNumber, token, rowsRef.current[index] as PersistedFile);
    if (deleteError) {
      notifyErrors(t('file_removal_failed.title'), [deleteError]);
      return;
    }

    const currentIndex = keysRef.current.indexOf(key);
    if (currentIndex === -1) {
      return;
    }
    keysRef.current.splice(currentIndex, 1);
    save(rowsRef.current.filter((_, i) => i !== currentIndex));
  };

  const handleAddRow = () => {
    if (rows.length >= maxFiles) {
      return;
    }

    save([...rows, {}]);
  };

  const disabled = readonly || isEmptyPreview;
  const canAdd = !disabled && rows.length < maxFiles;
  const descriptionError = t(DESCRIPTION_REQUIRED_ERROR);
  const hasDescriptionError = Boolean(rawErrors?.includes(descriptionError));
  const fieldErrors = rawErrors?.filter((error) => error !== descriptionError) ?? [];
  const errorText = fieldErrors.length ? formatErrors(fieldErrors) : undefined;

  return (
    <fieldset className='hdbt-form--file-repeater' id={baseId} key={refreshKey}>
      <legend className='hdbt-form--file-repeater__legend'>
        {label}
        {isRequired && <span aria-hidden='true'> *</span>}
      </legend>
      {rows.map((row, index) => {
        const key = keysRef.current[index];
        const rowId = `${baseId}_${index}`;
        const hasFile = Boolean(row.integrationID);
        const descriptionInvalid = hasDescriptionError && isMissingDescription(row);
        const canRemove =
          !disabled && (isDraft || !hasFile) && (rows.length > 1 || hasFile || Boolean(row.description));

        return (
          <div className='hdbt-form--file-repeater__row' key={key}>
            <div className='hdbt-form--fileinput'>
              <HDSFileInput
                accept={getAcceptAttribute(fieldFormats)}
                className={`hdbt-form--fileinput${!isDraft ? ' hdbt-form--fileinput--delete-disabled' : ''}`}
                defaultValue={fileFromRow(row)}
                disabled={disabled}
                dragAndDrop={false}
                errorText={index === 0 ? errorText : undefined}
                helperText={Drupal.t(
                  'Allowed types: @formats',
                  { '@formats': fieldFormats.join(', ') },
                  { context: 'Grants application' },
                )}
                id={`${rowId}_file`}
                invalid={index === 0 && Boolean(fieldErrors.length)}
                label={Drupal.t(
                  'Attachment @number',
                  { '@number': String(index + 1) },
                  { context: 'Grants application' },
                )}
                language={drupalSettings.path.currentLanguage}
                // 20mb in bytes
                maxSize={20 * 1024 * 1024}
                onChange={(files: File[]) => {
                  handleFileChange(key, files);
                }}
                required={isRequired && index === 0}
              />
            </div>
            <TextInput
              className='hdbt-form--file-repeater__description'
              disabled={disabled}
              errorText={descriptionInvalid ? descriptionError : undefined}
              id={`${rowId}_description`}
              invalid={descriptionInvalid}
              label={descriptionLabel}
              maxLength={descriptionMaxLength}
              onChange={(event) => {
                const { value } = event.target;
                updateRow(key, (current) => withDescription(current, value));
              }}
              required={descriptionRequired && Boolean(row.fileName)}
              value={row.description ?? ''}
            />
            {canRemove && (
              <Button
                className='hdbt-form__array-remove'
                iconStart={<IconCross />}
                id={`${rowId}_remove`}
                onClick={() => {
                  handleRemoveRow(key);
                }}
                theme={secondaryButtonTheme}
                type='button'
              >
                {Drupal.t('Remove attachment', {}, { context: 'Grants application' })}
              </Button>
            )}
          </div>
        );
      })}
      {canAdd && (
        <Button
          className='hdbt-form__array-add'
          iconStart={<IconPlus />}
          id={`${baseId}_add`}
          onClick={handleAddRow}
          theme={secondaryButtonTheme}
          type='button'
        >
          {Drupal.t('Add new attachment', {}, { context: 'Grants application' })}
        </Button>
      )}
      <p className='hdbt-form--file-repeater__limit'>
        {Drupal.t('You can add up to @count attachments.', { '@count': maxFiles }, { context: 'Grants application' })}
      </p>
    </fieldset>
  );
};

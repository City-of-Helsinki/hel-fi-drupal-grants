// biome-ignore-all lint/correctness/useHookAtTopLevel: @todo UHF-12501
// biome-ignore-all lint/correctness/useExhaustiveDependencies: @todo UHF-12501
// biome-ignore-all lint/suspicious/useIterableCallbackReturn: @todo UHF-12501
// biome-ignore-all lint/style/noNonNullAssertion: @todo UHF-12501
// biome-ignore-all lint/suspicious/noExplicitAny: @todo UHF-12501
import type { FieldProps, UiSchema } from '@rjsf/utils';
import { Checkbox, FileInput as HDSFileInput } from 'hds-react';
import { useAtomValue, useSetAtom } from 'jotai';
import type { ChangeEvent } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { defaultCheckboxStyle } from '@/react/common/constants/checkboxStyle';
import { SubmitStates } from '../enum/SubmitStates';
import {
  formConfigAtom,
  getApplicationNumberAtom,
  isEmptyPreviewAtom,
  pushNotificationAtom,
  shouldRenderPreviewAtom,
} from '../store';
import { formatErrors } from '../utils';
import { PreviewInput } from './Input';

type ATVFile = { fileId: number; fileName: string; fileType: string; href: string; size: number };

export type PersistedFile = Omit<ATVFile, 'href'> & {
  description?: string;
  integrationID: string;
  isDeliveredLater?: boolean;
  isIncludedInOtherFile?: boolean;
  isNewAttachment?: boolean;
};

/**
 * Upload a single file to the application's ATV document.
 *
 * The backend reads one file per request, so each file gets its own request.
 */
export async function uploadFile(
  field: string,
  applicationNumber: string,
  token: string,
  file: File,
  fileType: number,
): Promise<ATVFile> {
  const formData = new FormData();

  formData.append('fieldName', field);
  formData.append('file', file);

  const response = await fetch(`/${drupalSettings.path.currentLanguage}/application/${applicationNumber}/upload`, {
    method: 'POST',
    body: formData,
    headers: { 'X-CSRF-Token': token },
  });

  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error ?? 'File upload failed');
  }

  return { ...(await response.json()), fileType };
}

export const toPersistedFile = ({ href: integrationID, ...rest }: ATVFile): PersistedFile => ({
  integrationID,
  isDeliveredLater: false,
  isIncludedInOtherFile: false,
  isNewAttachment: true,
  ...rest,
});

const MAX_FILES = 10;

const filesFromATVData = (value?: ATVFile): File[] => {
  if (!value?.fileName) {
    return [];
  }

  const data = new Uint8Array(value.size);
  return [new File([data], value.fileName)];
};

/**
 * Allow uploading multiple files using Muu-liite-field.
 *
 * Add 'misc:multiple': 'true' to uiSchema to enable the feature.
 */
const multipleFilesFromATVData = (value?: { files: ATVFile[] } | { files?: [] }): any => {
  if (!value?.files?.length) {
    return [];
  }

  return value.files.map((file: ATVFile) => {
    const data = new Uint8Array(file.size);
    return new File([data], file.fileName);
  });
};

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Delete a persisted file from ATV.
 *
 * @return null on success (or if the file was never uploaded), otherwise an
 *   error message.
 */
export async function deleteFile(
  applicationNumber: string,
  token: string,
  existingData: Pick<PersistedFile, 'integrationID'> | undefined,
): Promise<string | null> {
  if (!existingData?.integrationID) {
    return null;
  }

  const fileUrl = new URL(existingData.integrationID);
  const attachmentId = fileUrl.pathname.split('/').filter(Boolean).pop();

  try {
    const response = await fetch(
      `/${drupalSettings.path.currentLanguage}/application/${applicationNumber}/delete/${attachmentId}`,
      {
        method: 'POST',
        headers: { 'X-CSRF-Token': token },
      },
    );

    if (!response.ok) {
      const json = await response.json().catch(() => null);
      return json?.error ?? 'Failed to remove file';
    }
  } catch (error) {
    return errorMessage(error);
  }

  return null;
}

export const ALLOWED_FORMATS = [
  'doc',
  'docx',
  'gif',
  'jpg',
  'jpeg',
  'pdf',
  'png',
  'ppt',
  'pptx',
  'rtf',
  'txt',
  'xls',
  'xlsx',
  'zip',
];

export const getFieldFormats = (uiSchema: UiSchema | undefined): string[] => {
  const formats = uiSchema?.['misc:formats'];

  if (!Array.isArray(formats)) {
    return ALLOWED_FORMATS;
  }

  const accepted = formats.filter((format) => {
    if (ALLOWED_FORMATS.includes(format)) {
      return true;
    }

    console.error('Illegal format value passed to FileInput field ', format);
    return false;
  });

  return accepted.length ? accepted : ALLOWED_FORMATS;
};

export const getAcceptAttribute = (formats: string[]): string => formats.map((format) => `.${format}`).join(',');

export const FileInput = ({
  formData,
  id,
  idSchema,
  label,
  name,
  onChange,
  rawErrors,
  readonly,
  required,
  uiSchema,
}: FieldProps) => {
  const [refreshKey, setRefreshKey] = useState(0);
  const { t } = useTranslation();
  const shouldRenderPreview = useAtomValue(shouldRenderPreviewAtom);
  const isEmptyPreview = useAtomValue(isEmptyPreviewAtom);
  const applicationNumber = useAtomValue(getApplicationNumberAtom);
  const { token } = useAtomValue(formConfigAtom)!;
  const pushNotification = useSetAtom(pushNotificationAtom);
  const { 'misc:file-type': fileType, 'misc:required': miscRequired } = uiSchema as UiSchema & {
    'misc:file-type': number;
    'misc:required'?: boolean;
  };
  const isRequired = required || miscRequired;
  const { isDeliveredLater, isIncludedInOtherFile } = formData || {};
  const multipleFiles = uiSchema?.['misc:multiple'] ?? false;
  const fieldFormats = getFieldFormats(uiSchema);
  const accept = getAcceptAttribute(fieldFormats);
  const allowedFormatsHelperText = Drupal.t(
    'Allowed types: @formats',
    { '@formats': fieldFormats.join(', ') },
    { context: 'Grants application' },
  );
  const defaultValue = multipleFiles ? multipleFilesFromATVData(formData) : filesFromATVData(formData);
  const submitState = useAtomValue(formConfigAtom)?.submitState;
  const isDraft = submitState === SubmitStates.DRAFT;

  if (shouldRenderPreview) {
    const isSimple = uiSchema?.['misc:variant'] === 'simple';
    const fileNames = defaultValue.map((file: File) => file.name).filter(Boolean);
    let previewValue: string | undefined;
    if (fileNames.length) {
      previewValue = fileNames.join(', ');
    } else if (!isSimple && isDeliveredLater) {
      previewValue = Drupal.t('Attachment will be delivered at later time', {}, { context: 'grants_attachments' });
    } else if (!isSimple && isIncludedInOtherFile) {
      previewValue = Drupal.t(
        'The attachment has been submitted as a single file or with another application',
        {},
        { context: 'grants_attachments' },
      );
    }
    return <PreviewInput value={previewValue} label={label} uiSchema={uiSchema} />;
  }

  /**
   * Show error notifications and reset the HDS FileInput.
   */
  const notifyErrors = (label: string, messages: string[]) => {
    if (!messages.length) {
      return;
    }

    for (const message of messages) {
      pushNotification({ children: <div>{message}</div>, label, type: 'error' });
    }
    setRefreshKey((prevKey) => prevKey + 1);
  };

  const deleteExisting = (existingData: PersistedFile | undefined) =>
    deleteFile(applicationNumber, token, existingData);

  /**
   * Upload/delete handler for a single file field.
   */
  const handleChange = async (files: File[], existingData: PersistedFile | undefined) => {
    const deleteError = await deleteExisting(existingData);
    if (deleteError) {
      notifyErrors(t('file_removal_failed.title'), [deleteError]);
      return;
    }

    if (!files.length) {
      onChange(undefined);
      return;
    }

    try {
      const result = await uploadFile(name, applicationNumber, token, files[0], fileType);
      onChange(toPersistedFile(result));
    } catch (error) {
      // The previous file has already been deleted, so clear the field.
      onChange(undefined);
      notifyErrors(t('file_upload_failed.title'), [errorMessage(error)]);
    }
  };

  /**
   * Upload/delete handler for a file upload field accepting multiple file uploads.
   */
  const handleMultiple = async (files: File[], existingData: { files: PersistedFile[] } | undefined) => {
    const existingFiles = existingData?.files ?? [];

    if (existingFiles.length > files.length) {
      const removed = existingFiles.filter((item) => !files.some((file) => file.name === item.fileName));
      const results = await Promise.all(removed.map((item) => deleteExisting(item)));
      const failed = removed.filter((_, i) => results[i] !== null);

      onChange({ files: existingFiles.filter((item) => !removed.includes(item) || failed.includes(item)) });
      notifyErrors(
        t('file_removal_failed.title'),
        results.filter((result): result is string => result !== null),
      );
      return;
    }

    const newFiles = files.slice(existingFiles.length);

    if (!newFiles.length) {
      return;
    }

    if (existingFiles.length + newFiles.length > MAX_FILES) {
      notifyErrors(t('too_many_files.title'), [t('too_many_files.title')]);
      return;
    }

    const uploaded: PersistedFile[] = [];
    const errors: string[] = [];
    for (const file of newFiles) {
      try {
        uploaded.push(toPersistedFile(await uploadFile(name, applicationNumber, token, file, fileType)));
      } catch (error) {
        errors.push(errorMessage(error));
      }
    }

    if (uploaded.length) {
      onChange({ files: [...existingFiles, ...uploaded] });
    }
    notifyErrors(t('file_upload_failed.title'), errors);
  };

  const inputElement = multipleFiles ? (
    <HDSFileInput
      accept={accept}
      defaultValue={defaultValue}
      helperText={allowedFormatsHelperText}
      disabled={readonly || isEmptyPreview}
      dragAndDrop={false}
      errorText={formatErrors(rawErrors)}
      hideLabel={false}
      id={id || name || ''}
      invalid={Boolean(rawErrors?.length)}
      label={label}
      language={drupalSettings.path.currentLanguage}
      // 20mb in bytes
      maxSize={20 * 1024 * 1024}
      multiple
      onChange={(files: File[]) => {
        handleMultiple(files, formData);
      }}
      required={isRequired}
      className={`hdbt-form--fileinput${!isDraft ? ' hdbt-form--fileinput--delete-disabled' : ''}`}
    />
  ) : (
    <HDSFileInput
      accept={accept}
      defaultValue={defaultValue}
      helperText={allowedFormatsHelperText}
      disabled={readonly || isEmptyPreview}
      dragAndDrop={false}
      errorText={formatErrors(rawErrors)}
      hideLabel={false}
      id={id || name || ''}
      invalid={Boolean(rawErrors?.length)}
      label={label}
      language={drupalSettings.path.currentLanguage}
      // 20mb in bytes
      maxSize={20 * 1024 * 1024}
      onChange={(files: File[]) => {
        handleChange(files, formData);
      }}
      required={isRequired}
      className={`hdbt-form--fileinput${!isDraft ? ' hdbt-form--fileinput--delete-disabled' : ''}`}
    />
  );

  if (uiSchema?.['misc:variant'] === 'simple') {
    return (
      <div className='hdbt-form--fileinput' id={idSchema?.$id} key={refreshKey}>
        {inputElement}
      </div>
    );
  }

  return (
    <div className='hdbt-form--fileinput' id={idSchema?.$id} key={refreshKey}>
      {inputElement}
      <Checkbox
        checked={isDeliveredLater || false}
        disabled={readonly || isEmptyPreview || Boolean(defaultValue.length)}
        id={`${name}-delivered-later`}
        label={Drupal.t('Attachment will be delivered at later time', {}, { context: 'grants_attachments' })}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          onChange({
            ...formData,
            isDeliveredLater: e.target.checked,
            isIncludedInOtherFile: e.target.checked ? false : isIncludedInOtherFile,
          });
        }}
        className='hdbt-form--checkbox'
        style={defaultCheckboxStyle}
      />
      <Checkbox
        checked={isIncludedInOtherFile || false}
        disabled={readonly || isEmptyPreview || Boolean(defaultValue.length)}
        id={`${name}-included-in-other-file`}
        label={Drupal.t(
          'The attachment has been submitted as a single file or with another application',
          {},
          { context: 'grants_attachments' },
        )}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          onChange({
            ...formData,
            isIncludedInOtherFile: e.target.checked,
            isDeliveredLater: e.target.checked ? false : isDeliveredLater,
          });
        }}
        className='hdbt-form--checkbox'
        style={defaultCheckboxStyle}
      />
    </div>
  );
};

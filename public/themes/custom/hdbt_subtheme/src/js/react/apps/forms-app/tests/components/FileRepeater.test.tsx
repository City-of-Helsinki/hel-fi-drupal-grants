import type { FieldProps, RJSFSchema } from '@rjsf/utils';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  DEFAULT_MAX_FILES,
  DESCRIPTION_MAX_LENGTH,
  DESCRIPTION_REQUIRED_ERROR,
  FileRepeater,
  type FileRepeaterValue,
  getDescriptionMaxLength,
  getMaxFiles,
  isMissingDescription,
  withDescription,
} from '../../components/FileRepeater';
import { SubmitStates } from '../../enum/SubmitStates';
import { formConfigAtom, formStateAtom } from '../../store';
import { TestProvider } from '../../testutils/TestProvider';

// jsdom has no DataTransfer, which the HDS file input needs. Test the
// repeater against a plain file input instead.
vi.mock('hds-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('hds-react')>()),
  FileInput: ({ id, label, onChange }: { id: string; label: string; onChange: (files: File[]) => void }) => (
    <>
      <label htmlFor={id}>{label}</label>
      <input id={id} onChange={(event) => onChange(Array.from(event.target.files ?? []))} type='file' />
    </>
  ),
}));

const ATV_HREF = 'https://atv.example.com/v1/documents/doc-1/attachments/123/';

const uploadResponse = (fileName: string, fileId = 123) =>
  new Response(JSON.stringify({ fileId, fileName, href: ATV_HREF.replace('123', String(fileId)), size: 4 }), {
    status: 200,
  });

type HarnessProps = {
  initial?: FileRepeaterValue;
  onValue: (value: FileRepeaterValue | undefined) => void;
  preview?: boolean;
  rawErrors?: string[];
  schema?: Record<string, unknown>;
  submitState?: string;
  uiSchema?: Record<string, unknown>;
};

/**
 * Feeds the field's changes back to it, like RJSF does.
 */
const Harness = ({ initial, onValue, rawErrors, schema, uiSchema }: Omit<HarnessProps, 'preview' | 'submitState'>) => {
  const [value, setValue] = useState<FileRepeaterValue | undefined>(initial);

  return (
    <FileRepeater
      {...({
        formData: value,
        idSchema: { $id: 'root_attachments_step_attachments_section_other_files' },
        name: 'other_files',
        onChange: (next: FileRepeaterValue) => {
          setValue(next);
          onValue(next);
        },
        rawErrors,
        schema: { title: 'Other attachment', type: 'object', ...schema },
        uiSchema: { 'misc:file-type': 0, 'ui:field': 'atvFileRepeater', ...uiSchema },
      } as unknown as FieldProps)}
    />
  );
};

const renderRepeater = ({ preview = false, submitState = SubmitStates.DRAFT, ...props }: HarnessProps) =>
  render(
    <TestProvider
      initialValues={[
        [formConfigAtom, { applicationNumber: 'TEST-0001', submitState, token: 'token' }],
        [
          formStateAtom,
          { currentStep: [0, { id: preview ? 'preview' : 'attachments_step', label: 'Step' }], validationCutoff: 0 },
        ],
      ]}
    >
      <Harness {...props} />
    </TestProvider>,
  );

const getById = (id: string): HTMLElement => {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`No element #${id}`);
  }
  return element;
};

const fileInput = (index: number) =>
  document.getElementById(`root_attachments_step_attachments_section_other_files_${index}_file`) as HTMLInputElement;

const descriptionInput = (index: number) =>
  document.getElementById(
    `root_attachments_step_attachments_section_other_files_${index}_description`,
  ) as HTMLInputElement;

const addButton = () => document.getElementById('root_attachments_step_attachments_section_other_files_add');

const pickFile = async (index: number, name: string) => {
  await act(async () => {
    fireEvent.change(fileInput(index), { target: { files: [new File(['data'], name, { type: 'application/pdf' })] } });
  });
};

describe('FileRepeater.tsx', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
  });

  describe('getMaxFiles', () => {
    test('defaults to 20 files', () => {
      expect(DEFAULT_MAX_FILES).toBe(20);
      expect(getMaxFiles(undefined)).toBe(20);
      expect(getMaxFiles({})).toBe(20);
      expect(getMaxFiles({ 'misc:max-files': 0 })).toBe(20);
      expect(getMaxFiles({ 'misc:max-files': 'many' })).toBe(20);
    });

    test('reads the limit from the uiSchema', () => {
      expect(getMaxFiles({ 'misc:max-files': 5 })).toBe(5);
      expect(getMaxFiles({ 'misc:max-files': '3' })).toBe(3);
    });
  });

  describe('withDescription', () => {
    test('sets the description', () => {
      expect(withDescription({ fileName: 'a.pdf' }, 'Budget')).toEqual({ fileName: 'a.pdf', description: 'Budget' });
    });

    test('drops an empty description so the mapping default applies', () => {
      expect(withDescription({ fileName: 'a.pdf', description: 'Budget' }, '')).toEqual({ fileName: 'a.pdf' });
      expect(withDescription({ fileName: 'a.pdf', description: 'Budget' }, '   ')).toEqual({ fileName: 'a.pdf' });
    });
  });

  describe('description options', () => {
    const schemaWithDescription = (description: RJSFSchema): RJSFSchema => ({
      properties: { files: { items: { properties: { description }, type: 'object' }, type: 'array' } },
      type: 'object',
    });

    test('reads the description max length from the schema', () => {
      expect(getDescriptionMaxLength(undefined)).toBe(DESCRIPTION_MAX_LENGTH);
      expect(getDescriptionMaxLength(schemaWithDescription({ type: 'string' }))).toBe(DESCRIPTION_MAX_LENGTH);
      expect(getDescriptionMaxLength(schemaWithDescription({ maxLength: 100, type: 'string' }))).toBe(100);
    });

    test('a description is missing only from a row with a file', () => {
      expect(isMissingDescription({})).toBe(false);
      expect(isMissingDescription({ description: 'Only text' })).toBe(false);
      expect(isMissingDescription({ fileName: 'a.pdf' })).toBe(true);
      expect(isMissingDescription({ description: '  ', fileName: 'a.pdf' })).toBe(true);
      expect(isMissingDescription({ description: 'Rent', fileName: 'a.pdf' })).toBe(false);
    });

    test('uses the title and max length of the schema', () => {
      renderRepeater({
        onValue: () => {},
        schema: schemaWithDescription({ maxLength: 100, title: 'Description of the attachment', type: 'string' }),
      });

      expect(descriptionInput(0).maxLength).toBe(100);
      expect(screen.getByLabelText('Description of the attachment')).toBe(descriptionInput(0));
    });

    test('defaults to the attachment description label', () => {
      renderRepeater({ onValue: () => {} });

      expect(descriptionInput(0).maxLength).toBe(DESCRIPTION_MAX_LENGTH);
      expect(screen.getByLabelText('Attachment description')).toBe(descriptionInput(0));
    });

    test('marks the description required on every row', () => {
      renderRepeater({
        initial: { files: [{ fileName: 'a.pdf', integrationID: ATV_HREF, size: 1 }, {}] },
        onValue: () => {},
        uiSchema: { 'misc:description-required': true },
      });

      // Also before the row has a file, so the marker doesn't appear mid-upload.
      expect(descriptionInput(0).required).toBe(true);
      expect(descriptionInput(1).required).toBe(true);
    });

    test('shows the missing description error on the rows missing it', () => {
      renderRepeater({
        initial: {
          files: [
            { fileName: 'a.pdf', integrationID: ATV_HREF, size: 1 },
            { description: 'Rent', fileName: 'b.pdf', integrationID: ATV_HREF.replace('123', '124'), size: 1 },
          ],
        },
        onValue: () => {},
        rawErrors: [DESCRIPTION_REQUIRED_ERROR],
        uiSchema: { 'misc:description-required': true },
      });

      const rowError = (index: number) =>
        document.getElementById(`root_attachments_step_attachments_section_other_files_${index}_description-error`);

      expect(rowError(0)?.textContent).toContain(DESCRIPTION_REQUIRED_ERROR);
      expect(rowError(1)).toBeNull();
      expect(screen.getAllByText(DESCRIPTION_REQUIRED_ERROR)).toHaveLength(1);
      // The error isn't repeated on the file input.
      expect(document.getElementById('root_attachments_step_attachments_section_other_files_0_file-error')).toBeNull();
    });
  });

  test('labels the field with the schema title and numbers the file inputs', () => {
    renderRepeater({ initial: { files: [{}, {}] }, onValue: () => {} });

    expect(document.querySelector('legend')?.textContent).toBe('Other attachment');
    expect(screen.getByLabelText('Attachment 1')).toBe(fileInput(0));
    expect(screen.getByLabelText('Attachment 2')).toBe(fileInput(1));
  });

  test('shows one empty row and the add button', () => {
    renderRepeater({ onValue: () => {} });

    expect(fileInput(0)).toBeTruthy();
    expect(descriptionInput(0)).toBeTruthy();
    expect(fileInput(1)).toBeNull();
    expect(addButton()).toBeTruthy();
    expect(screen.getByText('You can add up to 20 attachments.')).toBeTruthy();
  });

  test('adds a new file and description row', () => {
    const onValue = vi.fn();
    renderRepeater({ onValue });

    fireEvent.click(getById('root_attachments_step_attachments_section_other_files_add'));

    expect(fileInput(1)).toBeTruthy();
    expect(descriptionInput(1)).toBeTruthy();
    expect(onValue).toHaveBeenLastCalledWith({ files: [{}, {}] });
  });

  test('hides the add button at the limit', () => {
    renderRepeater({ initial: { files: [{}, {}] }, onValue: () => {}, uiSchema: { 'misc:max-files': 2 } });

    expect(addButton()).toBeNull();
  });

  test('uploads the file and keeps the description given before it', async () => {
    fetchMock.mockResolvedValueOnce(uploadResponse('budget.pdf'));
    const onValue = vi.fn();
    renderRepeater({ onValue });

    fireEvent.change(descriptionInput(0), { target: { value: 'Budget for 2027' } });
    await pickFile(0, 'budget.pdf');

    await waitFor(() =>
      expect(onValue).toHaveBeenLastCalledWith({
        files: [
          {
            description: 'Budget for 2027',
            fileId: 123,
            fileName: 'budget.pdf',
            fileType: 0,
            integrationID: ATV_HREF,
            isDeliveredLater: false,
            isIncludedInOtherFile: false,
            isNewAttachment: true,
            size: 4,
          },
        ],
      }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/en/application/TEST-0001/upload',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  test('writes the description of each row to its own file', async () => {
    const onValue = vi.fn();
    renderRepeater({
      initial: {
        files: [
          { fileName: 'a.pdf', integrationID: ATV_HREF, size: 1 },
          { fileName: 'b.pdf', integrationID: ATV_HREF.replace('123', '124'), size: 1 },
        ],
      },
      onValue,
    });

    fireEvent.change(descriptionInput(1), { target: { value: 'Second' } });

    expect(onValue).toHaveBeenLastCalledWith({
      files: [
        { fileName: 'a.pdf', integrationID: ATV_HREF, size: 1 },
        { description: 'Second', fileName: 'b.pdf', integrationID: ATV_HREF.replace('123', '124'), size: 1 },
      ],
    });
  });

  test('removes a row and deletes its file from ATV', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 200 }));
    const onValue = vi.fn();
    renderRepeater({
      initial: {
        files: [
          { description: 'First', fileName: 'a.pdf', integrationID: ATV_HREF, size: 1 },
          { description: 'Second', fileName: 'b.pdf', integrationID: ATV_HREF.replace('123', '124'), size: 1 },
        ],
      },
      onValue,
    });

    await act(async () => {
      fireEvent.click(getById('root_attachments_step_attachments_section_other_files_0_remove'));
    });

    expect(fetchMock).toHaveBeenCalledWith('/en/application/TEST-0001/delete/123', expect.anything());
    expect(onValue).toHaveBeenLastCalledWith({
      files: [{ description: 'Second', fileName: 'b.pdf', integrationID: ATV_HREF.replace('123', '124'), size: 1 }],
    });
    expect(descriptionInput(0).value).toBe('Second');
  });

  test('keeps the row when deleting its file fails', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'nope' }), { status: 500 }));
    const onValue = vi.fn();
    renderRepeater({
      initial: { files: [{ fileName: 'a.pdf', integrationID: ATV_HREF, size: 1 }] },
      onValue,
    });

    await act(async () => {
      fireEvent.click(getById('root_attachments_step_attachments_section_other_files_0_remove'));
    });

    expect(onValue).not.toHaveBeenCalled();
  });

  test('does not offer removing uploaded files after the application is sent', () => {
    renderRepeater({
      initial: { files: [{ fileName: 'a.pdf', integrationID: ATV_HREF, size: 1 }, {}] },
      onValue: () => {},
      submitState: SubmitStates.SUBMITTED,
    });

    expect(document.getElementById('root_attachments_step_attachments_section_other_files_0_remove')).toBeNull();
    expect(document.getElementById('root_attachments_step_attachments_section_other_files_1_remove')).toBeTruthy();
  });

  test('previews each uploaded file with its description', () => {
    renderRepeater({
      initial: {
        files: [
          { description: 'Budget', fileName: 'a.pdf', integrationID: ATV_HREF, size: 1 },
          { fileName: 'b.pdf', integrationID: ATV_HREF.replace('123', '124'), size: 1 },
          { description: 'No file yet' },
        ],
      },
      onValue: () => {},
      preview: true,
    });

    expect(screen.getByText('a.pdf: Budget, b.pdf')).toBeTruthy();
    expect(screen.queryByText(/No file yet/)).toBeNull();
  });
});

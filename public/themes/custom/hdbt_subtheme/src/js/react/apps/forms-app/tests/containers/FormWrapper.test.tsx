import { captureException } from '@sentry/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormWrapper } from '../../containers/FormWrapper';
import { SubmitStates } from '../../enum/SubmitStates';
import { isBeingSubmittedAtom, liveFormDataAtom, systemNotificationsAtom } from '../../store';
import { testResponseData } from '../../testutils/Data';
import type { RJSFFormData } from '../../types/RJSFFormData';

vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));
vi.mock('../../containers/RJSFFormContainer', () => ({
  RJSFFormContainer: ({ submitData }: { submitData: (data: RJSFFormData) => void }) => (
    <button type='button' onClick={() => submitData({})}>
      Submit
    </button>
  ),
}));

const fetchMock = vi.fn();
const formData = { step: { title: 'Latest edit' } };

const renderForm = (status: string) => {
  const store = createStore();
  const data = {
    ...testResponseData,
    applicationNumber: 'TEST-0001',
    form_data: {},
    settings: {},
    status,
  };

  render(
    <Provider store={store}>
      <FormWrapper applicationTypeId='75' data={data as never} formIdentifier='test_form' token='token' />
    </Provider>,
  );

  return store;
};

const openAutologoutDialog = () => {
  const dialog = document.createElement('div');
  dialog.id = 'autologout-confirm';
  document.body.append(dialog);
  dialog.dispatchEvent(new Event('dialog:aftercreate', { bubbles: true }));

  return dialog;
};

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  document.getElementById('autologout-confirm')?.remove();
});

describe('Autologout dialog', () => {
  it('Saves the latest edits as a draft and tells that the application is not submitted', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    const store = renderForm(SubmitStates.DRAFT);
    store.set(liveFormDataAtom, formData);

    const dialog = openAutologoutDialog();
    expect(dialog.textContent).toBe('Your application has not been submitted.');

    await waitFor(() =>
      expect(dialog.textContent).toBe('Your application has been saved as a draft, but it has not been submitted.'),
    );
    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/en/applications/test_form/TEST-0001?autosave=1');
    expect(options.method).toBe('PATCH');
    expect(JSON.parse(options.body).form_data).toEqual(formData);
  });

  it('Does not save an application that is already submitted', () => {
    const store = renderForm(SubmitStates.SUBMITTED);
    store.set(liveFormDataAtom, formData);

    const dialog = openAutologoutDialog();

    expect(dialog.textContent).toBe('');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Submitting with an expired session', () => {
  it('Shows an error, logs it to Sentry and allows a new attempt', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 }));
    const store = renderForm(SubmitStates.DRAFT);

    fireEvent.click(screen.getByText('Submit'));
    await waitFor(() => expect(store.get(systemNotificationsAtom)).toHaveLength(1));

    const [notification] = store.get(systemNotificationsAtom);
    render(notification.children);
    expect(notification).toMatchObject({
      autoClose: false,
      label: 'Application could not be submitted.',
      type: 'error',
    });
    expect(screen.getByText(/Your session has expired/)).toBeTruthy();
    expect(captureException).toHaveBeenCalledExactlyOnceWith(new Error('Unexpected backend error while submitting.'));
    await waitFor(() => expect(store.get(isBeingSubmittedAtom)).toBe(false));
  });
});

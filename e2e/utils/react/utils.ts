import path from 'path';
import { readdirSync } from 'fs';
import { expect, type Locator, type Page, test } from "@playwright/test";
import { type FormPreviewResponse } from './schemaFetcher';
import { type StepField } from './stepInspector';
import { logger } from "../logger";

const ATTACHMENTS_DIR = path.join(__dirname, '../data/attachments');

/**
 * Attachments available for upload.
 */
const ATTACHMENTS = readdirSync(ATTACHMENTS_DIR).sort();

/**
 * Attachments already uploaded during the current form flow.
 */
const usedAttachments = new Set<string>();

/**
 * Source strings of the attachment checkboxes keyed by checkbox id suffix.
 */
export const ATTACHMENT_CHECKBOX_LABELS: Record<string, string> = {
  'delivered-later': 'Attachment will be delivered at later time',
  'included-in-other-file': 'Attachment already delivered',
};

/**
 * Ways to fill an attachment field in the order they are cycled.
 */
const ATTACHMENT_MODES = ['upload', ...Object.keys(ATTACHMENT_CHECKBOX_LABELS)];

/**
 * Attachment fields filled during the current form flow.
 */
let attachmentFieldCount = 0;

/**
 * Frees every attachment for the next form flow.
 */
export function resetAttachments(): void {
  usedAttachments.clear();
  attachmentFieldCount = 0;
}

/**
 * Picks the attachment mode for the next field in the cycle.
 *
 * @param field
 *   The attachment field being filled.
 *
 * @return string
 *   Either 'upload' or an attachment checkbox id suffix.
 */
export function nextAttachmentMode(field: StepField): string {
  // Simple attachment fields have no checkboxes.
  if (field.simpleFile) return 'upload';

  // Start over from upload after the last mode.
  return ATTACHMENT_MODES[attachmentFieldCount++ % ATTACHMENT_MODES.length];
}

/**
 * Reserves an unused attachment the field accepts.
 *
 * An application rejects a file name it already holds, so every upload
 * has to use a file of its own.
 *
 * @param field
 *   The attachment field being filled.
 *
 * @return string
 *   The attachment file name.
 */
function reserveAttachment(field: StepField): string {
  const attachment = ATTACHMENTS.find((file) => {
    if (usedAttachments.has(file)) return false;
    return !field.fileFormats || field.fileFormats.includes(file.split('.').pop() ?? '');
  });

  if (!attachment) {
    throw new Error(
      `No unused attachment left for "${field.fieldName}". ` +
      `Add a file to e2e/utils/data/attachments.`
    );
  }

  usedAttachments.add(attachment);
  return attachment;
}

/**
 * Uploads the files an attachment field expects.
 *
 * Multi-file fields get two files and the rest get one.
 *
 * @param page
 *   The Playwright page instance.
 * @param fileInput
 *   The file input locator.
 * @param field
 *   The attachment field being filled.
 *
 * @return Promise<string[]>
 *   The uploaded file names.
 */
export async function uploadAttachments(page: Page, fileInput: Locator, field: StepField): Promise<string[]> {
  const attachments: string[] = [];

  for (let index = 0; index < (field.multipleFiles ? 2 : 1); index++) {
    const attachment = reserveAttachment(field);
    // Register before setInputFiles so we don't miss the response event.
    const uploadDone = page.waitForResponse(r => r.url().includes('/upload'), { timeout: 15_000 });
    await fileInput.setInputFiles(path.join(ATTACHMENTS_DIR, attachment));
    // Each upload must be completed before the next upload, otherwise only
    // one file is actually uploaded.
    const response = await uploadDone;

    if (!response.ok()) {
      throw new Error(
        `Uploading ${attachment} to "${field.fieldName}" failed with ` +
        `status ${response.status()}: ${await response.text()}`
      );
    }

    await expect(page.locator('.hdbt-form--fileinput').filter({ hasText: attachment })).toBeVisible();
    attachments.push(attachment);
  }

  return attachments;
}

/**
 * Uploads files with descriptions to a file repeater field.
 *
 * The first row gets its description before the file and the second row
 * after it, so both orders are covered. The preview shows each file as
 * "name: description", joined with a comma.
 *
 * @param page
 *   The Playwright page instance.
 * @param fieldId
 *   The DOM id of the repeater field.
 * @param field
 *   The repeater field being filled.
 * @param rowCount
 *   How many rows to fill.
 *
 * @return Promise<string[]>
 *   The filled rows as they appear in the preview.
 */
export async function fillFileRepeater(
  page: Page,
  fieldId: string,
  field: StepField,
  rowCount = 2,
): Promise<string[]> {
  const rows: string[] = [];

  for (let index = 0; index < rowCount; index++) {
    if (index > 0) {
      await page.click(`#${fieldId}_add`);
    }

    const fileInput = page.locator(`#${fieldId}_${index}_file`);
    const descriptionInput = page.locator(`#${fieldId}_${index}_description`);
    await expect(fileInput).toBeAttached();
    await expect(descriptionInput).toBeVisible();

    const attachment = reserveAttachment(field);
    const description = `Liitteen ${index + 1} kuvaus`;

    if (index % 2 === 0) {
      await descriptionInput.fill(description);
    }

    const uploadDone = page.waitForResponse(r => r.url().includes('/upload'), { timeout: 15_000 });
    await fileInput.setInputFiles(path.join(ATTACHMENTS_DIR, attachment));
    const response = await uploadDone;
    if (!response.ok()) {
      throw new Error(
        `Uploading ${attachment} to "${field.fieldName}" failed with ` +
        `status ${response.status()}: ${await response.text()}`
      );
    }
    await expect(page.locator(`#${fieldId} .hdbt-form--file-repeater__row`).nth(index)).toContainText(attachment);

    if (index % 2 === 1) {
      await descriptionInput.fill(description);
    }
    await expect(descriptionInput).toHaveValue(description);

    rows.push(`${attachment}: ${description}`);
  }

  return rows;
}

/**
 * Splits a filled file repeater value back into its rows.
 *
 * @param value
 *   The value stored by fillFileRepeater, rows joined with a comma.
 *
 * @return Array<{ fileName: string; description: string }>
 *   The file name and description of every row.
 */
export function fileRepeaterRows(value: string): Array<{ fileName: string; description: string }> {
  return value.split(', ').map((row) => {
    const [fileName, ...description] = row.split(': ');
    return { fileName, description: description.join(': ') };
  });
}

/**
 * Returns a function that looks up translated text by key.
 *
 * Use the returned function anywhere you need a field label or message
 * in the correct language. If no translation exists for the key,
 * the key itself is returned so the test does not silently break.
 *
 * @param data
 *   The form data containing all translations.
 * @param language
 *   The language code to translate into. Defaults to 'fi'.
 */
export function createTranslator(data: FormPreviewResponse, language: string = 'fi'): (key: string) => string {
  const map = data.translations[language]?.translation ?? {};
  return (key: string) => map[key] ?? key;
}

/**
 * Verify the React application has been fully loaded.
 *
 * @param page
 *   The Playwright page instance.
 * @param attempts
 *   How many times to attempt the reload.
 */
export async function waitForFormLoad(page: Page, attempts = 3) {
  await test.step('Wait for React form to load', async () => {
    const form = page.locator('#grants-form .grants-form');
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        await form.waitFor({ state: 'visible', timeout: 15_000 });
        return;
      } catch {
        if (attempt === attempts) throw new Error('React form did not load.');
        logger(`React form did not load, reloading. Attempt ${attempt} of ${attempts}.`);
        await page.reload();
      }
    }
  });
}

/**
 * Listens for the server response that creates the draft application
 * and reads the application number from it.
 *
 * The number is assigned by the server the moment the form is opened
 * for the first time. We need it to build the correct form URL for
 * the rest of the test steps.
 *
 * @param page
 *   The Playwright page instance to attach the listener to.
 */
export const captureApplicationNumber = (page: Page): Promise<string> =>
  test.step('Capture application number from draft creation request', () =>
    new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The draft creation request was not received.')), 60_000);
      page.route(/\/applications\/.*\/draft/, async (route) => {
        if (route.request().method() !== 'POST') {
          return route.continue();
        }
        try {
          const response = await route.fetch();
          const json = await response.json();
          await route.fulfill({ response });
          await page.unroute(/\/applications\/.*\/draft/);
          clearTimeout(timer);
          resolve(json.application_number as string);
        } catch (err) {
          clearTimeout(timer);
          reject(err);
        }
      }).catch(reject);
    })
  );

/**
 * Fail the test when the form is outside its application period or has no acting years.
 *
 * @param settings
 *   The form settings from the preview endpoint.
 * @param formID
 *   The form identifier.
 */
export async function assertApplicationOpen(
  settings: FormPreviewResponse['settings'],
  formID: string,
) {
  await test.step('Assert the application period is open', async () => {
    const now = new Date();
    const open = settings.application_open ? new Date(settings.application_open) : null;
    const close = settings.application_close ? new Date(settings.application_close) : null;
    const isOpen = settings.continuous === true || Boolean(open && close && open < now && close > now);

    expect(
      isOpen,
      `The form "${formID}" is closed. ` +
      `Application period: ${settings.application_open || 'missing'} – ${settings.application_close || 'missing'}. ` +
      `Run 'drush gaof' to open the form or create an application metadata entity for the form at /admin/tools/application-metadata.`,
    ).toBe(true);
  });

  await test.step('Assert the form has acting years', async () => {
    expect(
      settings.acting_years ?? [],
      `The form "${formID}" has no acting years. Add them to its application metadata at /admin/tools/application-metadata.`,
    ).not.toHaveLength(0);
  });
}

/**
 * Checks that the error summary notification at the top of the form
 * is visible and contains at least one missing-field item.
 *
 * Used after submitting the empty form to confirm that all required
 * fields produced an error message.
 *
 * @param page
 *   The Playwright page instance.
 */
export const assertMissingInputsVisible = (page: Page) =>
  test.step('Assert missing-input summary notification is visible', async () => {
    const missingInputItems = (page: Page) => page.locator('[class*="notification_hds-notification--error__"] li');
    await expect(missingInputItems(page).first()).toBeVisible();
  });

/**
 * Checks that the error summary notification is no longer visible.
 *
 * Used after filling all required fields to confirm that the form
 * no longer shows any missing-field errors.
 *
 * @param page
 *   The Playwright page instance.
 */
export const assertMissingInputsGone = (page: Page) =>
  test.step('Assert missing-input summary notification is gone', async () => {
    await expect(
      page.locator('[class*="notification_hds-notification--error__"]')
    ).not.toBeVisible();
  });

/**
 * Checks that the inline error message below a field is no longer
 * visible, confirming the field was filled with an accepted value.
 *
 * @param page
 *   The Playwright page instance.
 * @param fieldId
 *   The HTML id of the field whose error to check.
 */
export const assertFieldErrorGone = (page: Page, fieldId: string) =>
  test.step(`Assert inline error gone: ${fieldId}`, async () => {
    await expect(page.locator(`#${fieldId}-error`)).not.toBeVisible();
  });

/**
 * Clicks every step button in the stepper and returns to the first
 * step, triggering validation on every step along the way.
 *
 * This causes the form to show all required-field error messages at
 * once, so the test can check that every required field is flagged.
 *
 * @param page
 *   The Playwright page instance.
 */
export const gatherRequiredFieldWarnings = (page: Page) =>
  test.step('Click through all stepper buttons and return to first step', async () => {
    await waitForFormLoad(page);
    const stepper = page.locator('.hdbt-form--stepper');
    const buttons = stepper.getByRole('button');
    const count = await buttons.count();
    for (let i = 0; i < count; i++) {
      const button = buttons.nth(i);
      if (await button.isDisabled()) continue;
      await button.click();
    }
    await buttons.nth(0).click();
  });

/**
 * Clicks the stepper button at numeric position "i" to navigate to that step.
 *
 * @param page
 *   The Playwright page instance.
 * @param i
 *   The zero-based index of the step button to click.
 */
export async function clickOnStep(page: Page, i: number) {
  const buttons = page.locator('.hdbt-form--stepper').getByRole('button');
  await buttons.nth(i).click();
}

/**
 * Clicks the stepper button whose label matches the given translation
 * key.
 *
 * @param page
 *   The Playwright page instance.
 * @param t
 *   The translation function for the current language.
 * @param name
 *   The translation key for the step title, e.g. 'confirm_and_submit.title'.
 */
export async function clickOnStepWithTitle(page: Page, t: (key: string) => string, name: string) {
  const button = page.locator('.hdbt-form--stepper').getByRole('button', { name: t(name)});
  await expect(button).toBeVisible();
  await button.click();
}

/**
 * Clicks the "Save as draft" button and waits for the page to reload.
 *
 * @param page
 *   The Playwright page instance.
 * @param t
 *   The translation function used to find the button by its label.
 */
export async function saveDraft(page: Page, t: (key: string) => string) {
  const button = page.locator('.hdbt-form--actions').getByRole('button', { name: t('save_as_draft') });
  await expect(button).toBeVisible();
  // Wait for the form to store the latest answers.
  await page.waitForTimeout(2_500);
  await button.click();
  await page.waitForLoadState('domcontentloaded');
}

/**
 * Verify an application appears in an oma-asiointi list.
 *
 * @param page
 *   The Playwright page instance.
 * @param applicationNumber
 *   The application number to find.
 * @param list
 *   The list to search, drafts or sent.
 */
export async function assertApplicationInList(
  page: Page,
  applicationNumber: string,
  list: 'drafts' | 'sent',
) {
  logger(`Locating application ${applicationNumber} in the ${list} list...`);
  await page.goto('/fi/oma-asiointi');
  await page.waitForURL('**/oma-asiointi');

  const container = page.locator(`#own-applications__${list}`);
  const row = container.locator('.card', { hasText: applicationNumber });
  const activePage = container.locator('.hds-pagination__item-link--active');
  // The next button is a link while there are pages left and a disabled button on the last page.
  const nextPage = container.locator('a.hds-pagination__button-next');

  // Wait for the first page to render before paging through.
  await container.locator('.card').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => undefined);

  // The list paginates client-side, so step through the pages until the row is found.
  let pageNumber = 1;
  while ((await row.count()) === 0) {
    if ((await nextPage.count()) === 0) break;
    await nextPage.click();
    await expect(activePage).toHaveText(String(pageNumber + 1));
    pageNumber += 1;
  }

  await expect(row).toBeVisible();
  logger(`Application ${applicationNumber} found in the ${list} list.`);
}

/**
 * Remove a draft application from oma-asiointi and verify the notification and that it is gone.
 *
 * @param page
 *   The Playwright page instance.
 * @param applicationNumber
 *   The application number of the draft to remove.
 */
export async function deleteDraft(page: Page, applicationNumber: string) {
  logger(`Attempting to delete draft ${applicationNumber}...`);
  await page.goto('/fi/oma-asiointi');
  await page.waitForURL('**/oma-asiointi');
  await page.locator(`.application-delete-link-${applicationNumber}`).click();
  await page.locator('#own-applications__delete-draft-confirm').click();
  await page.waitForURL('**/oma-asiointi');
  await expect(
    page.locator('.messages__container .hds-notification .hds-notification__body').filter({ hasText: 'Luonnos poistettu' })
  ).toBeVisible();
  await expect(page.locator(`.application-delete-link-${applicationNumber}`)).toHaveCount(0);
  logger(`Draft ${applicationNumber} deleted.`);
}

/**
 * Clicks the "Next" or "Preview" button to move to the next step.
 *
 * @param page
 *   The Playwright page instance.
 */
export async function clickNext(page: Page) {
  await test.step('Click Next', async () => {
    const formActions = page.locator('.hdbt-form--actions');
    const button = formActions.getByRole('button', {name: /Next|Seuraava|Nästa|Preview|Esikatseluun|För förhandsvisning/i});
    await expect(button).toBeVisible();
    await button.click();
  });
}

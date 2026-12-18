import { expect, type Page, test } from '@playwright/test';
import { selectRole } from '../../../utils/auth_helpers';
import { craftSchema } from '../../../utils/react/schemaFetcher';
import type { StepField } from '../../../utils/react/stepInspector';
import {
  assertApplicationOpen,
  captureApplicationNumber,
  clickOnStepWithTitle,
  createTranslator,
  deleteDraft,
  fileRepeaterRows,
  fillFileRepeater,
  saveDraft,
  waitForFormLoad,
} from '../../../utils/react/utils';

/**
 * No form uses the file repeater yet, so the test borrows the "Muu liite"
 * field of kuva_toiminta (ID47). That field already has a multiple_files
 * mapping, which is what the repeater is meant to be mapped with.
 */
const FORM_ID = 'kuva_toiminta';
const FORM_URL = `/fi/application/new/${FORM_ID}`;
const FIELD_PATH = ['attachments_step', 'attachments_section', 'other_attachment_fieldset', 'other_attachment_fieldset_file'];
const FIELD_ID = `root_${FIELD_PATH.join('_')}`;
const MAX_FILES = 3;

const field = { fieldName: FIELD_PATH[FIELD_PATH.length - 1], fieldPath: FIELD_PATH } as StepField;

/**
 * Serve the form with the "Muu liite" field turned into a file repeater.
 *
 * @param page
 *   The Playwright page instance.
 */
async function useFileRepeater(page: Page): Promise<void> {
  await page.route(new RegExp(`/(fi|sv|en)/applications/${FORM_ID}/[^/?]+(\\?.*)?$`), async (route) => {
    if (route.request().method() !== 'GET' || route.request().resourceType() !== 'fetch') {
      return route.fallback();
    }

    const response = await route.fetch();
    const json = await response.json();
    const fieldset = json.ui_schema.attachments_step.attachments_section.other_attachment_fieldset;
    fieldset.other_attachment_fieldset_file = {
      ...fieldset.other_attachment_fieldset_file,
      'misc:max-files': MAX_FILES,
      'misc:multiple': undefined,
      'misc:variant': undefined,
      'ui:field': 'atvFileRepeater',
    };

    await route.fulfill({ response, json });
  });
}

const repeaterRows = (page: Page) => page.locator(`#${FIELD_ID} .hdbt-form--file-repeater__row`);

test('File repeater uploads files with a description for each', async ({ page }) => {
  await selectRole(page, 'REGISTERED_COMMUNITY');

  const formData = await craftSchema(FORM_ID, `/fi/application/preview/${FORM_ID}`);
  await assertApplicationOpen(formData.settings, FORM_ID);
  const t = createTranslator(formData as any, 'fi');
  const attachmentsStepTitle = (formData.schema.properties.attachments_step as { title: string }).title;

  await useFileRepeater(page);
  const applicationNumberPromise = captureApplicationNumber(page);
  const [, applicationNumber] = await Promise.all([page.goto(FORM_URL), applicationNumberPromise]);

  try {
    await page.goto(`${FORM_URL}/${applicationNumber}`);
    await waitForFormLoad(page);
    await clickOnStepWithTitle(page, t, attachmentsStepTitle);

    let rows: ReturnType<typeof fileRepeaterRows> = [];

    await test.step('Start with one file and description row', async () => {
      await expect(repeaterRows(page)).toHaveCount(1);
      await expect(page.locator(`#${FIELD_ID}_0_description`)).toHaveValue('');
      await expect(page.locator(`#${FIELD_ID}_add`)).toBeVisible();
    });

    await test.step('"Add new attachment" adds rows up to the limit', async () => {
      rows = fileRepeaterRows((await fillFileRepeater(page, FIELD_ID, field, MAX_FILES)).join(', '));
      await expect(repeaterRows(page)).toHaveCount(MAX_FILES);
      await expect(page.locator(`#${FIELD_ID}_add`)).toHaveCount(0);
    });

    await test.step('Removing a row deletes its file and keeps the other rows', async () => {
      const deleted = page.waitForResponse((r) => r.url().includes('/delete/'));
      await page.click(`#${FIELD_ID}_1_remove`);
      expect((await deleted).ok()).toBe(true);

      await expect(repeaterRows(page)).toHaveCount(MAX_FILES - 1);
      await expect(repeaterRows(page).nth(1)).toContainText(rows[2].fileName);
      await expect(page.locator(`#${FIELD_ID}_1_description`)).toHaveValue(rows[2].description);
      await expect(page.locator(`#${FIELD_ID}_add`)).toBeVisible();
    });

    await test.step('Clearing a description leaves it out of the saved file', async () => {
      await page.fill(`#${FIELD_ID}_1_description`, '');
    });

    await test.step('The draft stores the description with its file', async () => {
      const saveRequest = page.waitForRequest(
        (r) => r.method() === 'PATCH' && r.url().includes(`/applications/${FORM_ID}/${applicationNumber}`),
      );
      await saveDraft(page, t);
      const body = (await saveRequest).postDataJSON();

      const files = FIELD_PATH.reduce((data, key) => data?.[key], body.form_data).files;
      expect(files).toHaveLength(2);
      expect(files[0]).toMatchObject({ description: rows[0].description, fileName: rows[0].fileName, fileType: 0 });
      expect(files[0].integrationID).toBeTruthy();
      expect(files[1]).toMatchObject({ fileName: rows[2].fileName, fileType: 0 });
      expect(files[1]).not.toHaveProperty('description');

      const attachmentNames = body.attachments.map((attachment: { fileName: string }) => attachment.fileName);
      expect(attachmentNames).toEqual(expect.arrayContaining([rows[0].fileName, rows[2].fileName]));
      expect(attachmentNames).not.toContain(rows[1].fileName);
    });

    await test.step('The draft shows the saved files and descriptions', async () => {
      await page.goto(`${FORM_URL}/${applicationNumber}`);
      await waitForFormLoad(page);
      await clickOnStepWithTitle(page, t, attachmentsStepTitle);

      await expect(repeaterRows(page)).toHaveCount(2);
      await expect(repeaterRows(page).nth(0)).toContainText(rows[0].fileName);
      await expect(page.locator(`#${FIELD_ID}_0_description`)).toHaveValue(rows[0].description);
      await expect(repeaterRows(page).nth(1)).toContainText(rows[2].fileName);
      await expect(page.locator(`#${FIELD_ID}_1_description`)).toHaveValue('');
    });

    await test.step('The preview lists each file with its description', async () => {
      await clickOnStepWithTitle(page, t, 'confirm_and_submit.title');
      await expect(page.locator('.hdbt-form__preview')).toContainText(
        `${rows[0].fileName}: ${rows[0].description}, ${rows[2].fileName}`,
      );
    });
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await deleteDraft(page, applicationNumber);
  }
});

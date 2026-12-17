// biome-ignore-all lint/suspicious/noExplicitAny: Builds JSON schema fragments.
import {
  ATTACHMENT_SECTION_FIXED,
  FIELD_TYPES,
  STANDARD_ATTACHMENTS,
  STANDARD_PAGES,
  STANDARD_SECTIONS,
} from './constants';
import type {
  Element,
  FieldElement,
  GroupElement,
  InfoElement,
  LangText,
  Page,
  Reference,
  Section,
  Specification,
} from './types';

export type FieldSummary = {
  number: string;
  kind: string;
  label: string;
  path: string;
  type: string;
  value_type: string | null;
  required: boolean;
  conditional: boolean;
  notes: string;
  avus2: { ID: string; label: string } | null;
};

export type Generated = {
  form: { name: LangText; settings: any };
  fixtures: { schema: any; uiSchema: any; translation: { translations: Record<string, LangText> }; settings: any };
  fields: FieldSummary[];
  mapping_draft: Record<string, any>;
  notes: string[];
};

const STANDARD_STEP_KEYS: Record<string, string> = {
  grant_info: 'grant_info_step',
  budget: 'budget_step',
  attachments: 'attachments_step',
};

const FILE_PROPERTIES = {
  description: { type: 'string' },
  file_id: { type: 'integer' },
  fileName: { type: 'string' },
  fileType: { type: 'integer' },
  integrationID: { type: 'string' },
  isDeliveredLater: { type: 'boolean' },
  isIncludedInOtherFile: { type: 'boolean' },
  isNewAttachment: { type: 'boolean' },
  size: { type: 'integer' },
};

const hasText = (text?: LangText) =>
  !!text && (text.fi.trim() !== '' || text.sv.trim() !== '' || text.en.trim() !== '');

/** Turns a Finnish title into a technical name. */
export const slugify = (value: string, maxLength = 40) => {
  const slug = value
    .toLowerCase()
    .replace(/[äå]/g, 'a')
    .replace(/ö/g, 'o')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug.slice(0, maxLength).replace(/_+$/g, '');
};

const camelCase = (value: string) => value.replace(/_([a-z0-9])/g, (_m, c: string) => c.toUpperCase());

/** Display numbers for pages, sections and elements, keyed by id. */
export const getNumbers = (spec: Specification) => {
  const numbers: Record<string, string> = {};
  spec.pages.forEach((page, pageIndex) => {
    const pageNumber = `${pageIndex + 1}`;
    numbers[page.id] = pageNumber;
    page.sections.forEach((section, sectionIndex) => {
      const sectionNumber = `${pageNumber}.${sectionIndex + 1}`;
      numbers[section.id] = sectionNumber;
      if (section.kind !== 'custom') return;
      section.elements.forEach((element, elementIndex) => {
        const elementNumber = `${sectionNumber}.${elementIndex + 1}`;
        numbers[element.id] = elementNumber;
        if (element.kind === 'group') {
          element.elements.forEach((child, childIndex) => {
            numbers[child.id] = `${elementNumber}.${childIndex + 1}`;
          });
        }
      });
    });
  });
  return numbers;
};

/** Generates fixtures, a field list and an Avustus2 mapping draft. */
/** Years in the acting years text, e.g. "2026, 2027" or "2026–2027". */
const parseYears = (text: string): number[] => {
  const years = Array.from(text.matchAll(/\b(?:19|20)\d{2}\b/g), (match) => Number(match[0]));
  if (years.length === 2 && /[–-]/.test(text) && years[1] > years[0] && years[1] - years[0] < 10) {
    return Array.from({ length: years[1] - years[0] + 1 }, (_, i) => years[0] + i);
  }
  return Array.from(new Set(years));
};

/** Opening and closing time from an application period like "1.1.2026–30.7.2029". */
const parsePeriod = (text: string): [string, string] => {
  const pad = (value: string) => value.padStart(2, '0');
  const dates = Array.from(
    text.matchAll(/(\d{1,2})\.(\d{1,2})\.(\d{4})/g),
    ([, d, m, y]) => `${y}-${pad(m)}-${pad(d)}`,
  );
  if (dates.length < 2) return [dates[0] ? `${dates[0]}T00:00:00` : '', ''];
  return [`${dates[0]}T00:00:00`, `${dates[1]}T23:59:00`];
};

/** Form identifier from the Finnish name, as in the existing forms (max 32 characters). */
const formIdentifier = (name: string): string =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32)
    .replace(/_+$/, '');

export const generate = (spec: Specification, reference: Reference | null): Generated => {
  const numbers = getNumbers(spec);
  const usedKeys = new Set<string>();
  const translations: Record<string, LangText> = {};
  const definitions: Record<string, any> = {};
  const properties: Record<string, any> = {};
  const uiSchema: Record<string, any> = {};
  const fields: FieldSummary[] = [];
  const notes: string[] = [];
  const pathsByNumber: Record<string, string> = {};
  const sums: Array<{ ui: any; element: FieldElement; number: string }> = [];

  const uniqueKey = (wanted: string | undefined, fallback: string) => {
    const base = (wanted && slugify(wanted)) || fallback;
    let key = /^[a-z]/.test(base) ? base : `f_${base}`;
    let i = 2;
    while (usedKeys.has(key)) {
      key = `${base}_${i}`;
      i += 1;
    }
    usedKeys.add(key);
    return key;
  };

  const addText = (key: string, text?: LangText) => {
    if (hasText(text)) {
      translations[key] = { fi: text?.fi ?? '', sv: text?.sv ?? '', en: text?.en ?? '' };
      return true;
    }
    return false;
  };

  const paragraph = (translationKey: string) => ({
    schema: { type: 'array', items: [{ title: translationKey, type: 'null' }] },
    ui: { 'ui:field': 'textParagraph' } as any,
  });

  const tooltipOptions = (key: string) => ({
    tooltipLabel: `${key}.title`,
    tooltipButtonLabel: `${key}.title`,
    tooltipText: `${key}.tooltip`,
  });

  const note = (number: string, label: string, text: string) => notes.push(`${number} ${label}: ${text}`);

  const buildField = (element: FieldElement, number: string, path: string) => {
    const key = path.split('.').pop()?.replace('[]', '') ?? '';
    const titleKey = `${key}.title`;
    addText(titleKey, element.title);
    const schema: any = { title: titleKey };
    const ui: any = {};

    switch (element.type) {
      case 'text':
      case 'textarea':
        schema.type = 'string';
        if (element.maxLength) schema.maxLength = Number(element.maxLength);
        if (element.type === 'textarea') ui['ui:widget'] = 'textarea';
        break;
      case 'integer':
        schema.type = 'integer';
        if (element.min !== null && element.min !== undefined) schema.minimum = Number(element.min);
        if (element.max !== null && element.max !== undefined) schema.maximum = Number(element.max);
        break;
      case 'euro':
        schema.type = 'string';
        schema.format = 'decimal-number';
        if (element.min !== null && element.min !== undefined)
          note(number, element.title.fi, `pienin arvo ${element.min}`);
        if (element.max !== null && element.max !== undefined)
          note(number, element.title.fi, `suurin arvo ${element.max}`);
        break;
      case 'date':
        schema.type = 'string';
        ui['ui:widget'] = 'date';
        break;
      case 'yesno':
        schema.enum = [false, true];
        ui['ui:widget'] = 'radio';
        ui['ui:enumNames'] = ['boolean.no', 'boolean.yes'];
        break;
      case 'radio':
      case 'select':
      case 'multiselect': {
        const values = element.options.map((_option, index) => `${index + 1}`);
        element.options.forEach((option, index) => {
          addText(`${key}.${index + 1}`, option);
        });
        const enumNames = values.map((value) => `${key}.${value}`);
        if (element.type === 'multiselect') {
          schema.type = 'array';
          schema.uniqueItems = true;
          schema.items = { type: 'string', enum: values };
          if (element.required) schema.minItems = 1;
        } else {
          schema.type = 'string';
          schema.enum = values;
          ui['ui:widget'] = element.type;
        }
        ui['ui:enumNames'] = enumNames;
        break;
      }
      case 'checkbox':
        // The title is the checkbox label. A separate checkboxLabel would
        // render the title twice: as the fieldset legend and next to the box.
        schema.type = 'boolean';
        if (element.required) schema.enum = [true];
        break;
      case 'sum':
        schema.type = 'string';
        ui['ui:field'] = 'computedSum';
        ui['misc:exclude-from-submit'] = true;
        ui['ui:options'] = { sourceFields: [] };
        sums.push({ ui, element, number });
        break;
      case 'attachment':
        schema.type = 'object';
        schema.properties = { [`${key}_file`]: { title: 'file.title', type: 'object', properties: FILE_PROPERTIES } };
        ui[`${key}_file`] = {
          'misc:file-type': 0,
          'misc:required': element.required,
          'ui:help': 'other_attachment_fieldset.ui_help',
          'ui:field': 'atvFile',
        };
        note(number, element.title.fi, 'liitteen tiedostotyyppi (misc:file-type) pitää tarkistaa');
        break;
    }

    if (addText(`${key}.tooltip`, element.tooltip)) {
      ui['ui:options'] = { ...(ui['ui:options'] || {}), ...tooltipOptions(key) };
      // A checkbox shows a tooltip only inside a fieldset, which needs its own
      // checkbox label. Same pattern as rent_market_based in the sport form.
      if (element.type === 'checkbox') ui['ui:options'].checkboxLabel = 'boolean.yes';
    }

    return { key, schema, ui };
  };

  const summarize = (element: Element, number: string, path: string, valueType: string | null) => {
    fields.push({
      number,
      kind: element.kind,
      label: element.title.fi,
      path,
      type:
        element.kind === 'field' ? FIELD_TYPES[element.type].label : element.kind === 'group' ? 'Ryhmä' : 'Ohjeteksti',
      value_type: valueType,
      required: element.kind === 'field' ? element.required : false,
      conditional: element.conditional,
      notes: element.notes,
      avus2: valueType
        ? { ID: camelCase(path.split('.').pop()?.replace('[]', '') ?? ''), label: element.title.fi }
        : null,
    });
    pathsByNumber[number] = path;
    if (element.conditional) notes.push(`${number} ${element.title.fi}: ehdollinen, ehto annetaan erikseen`);
    if (element.notes) note(number, element.title.fi, element.notes);
  };

  /** Adds a description paragraph and a leaf element to the given property maps. */
  const addLeaf = (
    element: FieldElement | InfoElement,
    parentPath: string,
    target: { properties: any; ui: any; required: string[] },
    inline: boolean,
  ) => {
    const number = numbers[element.id];
    const fallback =
      element.kind === 'info' ? `info_${number.replace(/\./g, '_')}` : `field_${number.replace(/\./g, '_')}`;
    const key = uniqueKey(element.key || element.title.fi, fallback);
    const path = `${parentPath}.${key}`;

    if (element.kind === 'info') {
      const textKey = `${key}.value`;
      addText(textKey, element.text);
      const { schema, ui } = paragraph(textKey);
      if (element.highlighted) ui['misc:variant'] = 'infobox';
      target.properties[key] = schema;
      target.ui[key] = ui;
      summarize(element, number, path, null);
      return;
    }

    if (addText(`${key}.description`, element.description)) {
      const { schema, ui } = paragraph(`${key}.description`);
      target.properties[`${key}_description`] = schema;
      target.ui[`${key}_description`] = ui;
    }
    const built = buildField({ ...element }, number, path);
    target.properties[key] = built.schema;
    target.ui[key] = inline ? { ...built.ui, 'ui:classNames': 'hdbt-react-form__inline-field' } : built.ui;
    if (element.required && element.type !== 'attachment' && element.type !== 'multiselect') target.required.push(key);
    if (element.required && element.type === 'multiselect') target.required.push(key);
    summarize(element, number, path, element.type === 'attachment' ? null : FIELD_TYPES[element.type].valueType);
  };

  const addGroup = (
    element: GroupElement,
    parentPath: string,
    target: { properties: any; ui: any; required: string[] },
  ) => {
    const number = numbers[element.id];
    const key = uniqueKey(element.key || element.title.fi, `group_${number.replace(/\./g, '_')}`);
    addText(`${key}.title`, element.title);
    const hasDescription = addText(`${key}.description`, element.description);
    const inner = { properties: {} as any, ui: {} as any, required: [] as string[] };
    const childPath = element.repeating ? `${parentPath}.${key}[]` : `${parentPath}.${key}`;
    summarize(element, number, element.repeating ? `${parentPath}.${key}` : childPath, null);
    element.elements.forEach((child) => {
      addLeaf(child, childPath, inner, element.inline);
    });

    const object: any = { type: 'object', properties: inner.properties };
    if (inner.required.length) object.required = inner.required;
    const ui: any = { ...inner.ui };
    if (element.inline) ui['ui:classNames'] = 'hdbt-react-form__inline-field-group';

    if (element.repeating) {
      const itemKey = `_${key}_item`;
      definitions[itemKey] = { ...object, title: `${key}.title` };
      const array: any = {
        title: `${key}.title`,
        type: 'array',
        items: { $ref: `#/definitions/${itemKey}` },
        additionalItems: { $ref: `#/definitions/${itemKey}` },
      };
      if (hasDescription) array.description = `${key}.description`;
      if (element.minItems) array.minItems = Number(element.minItems);
      if (element.maxItems) array.maxItems = Number(element.maxItems);
      target.properties[key] = array;
      const options: any = {};
      if (addText(`${key}.add`, element.addText)) options.addText = `${key}.add`;
      target.ui[key] = { 'ui:options': options, items: ui };
      if (element.minItems) target.required.push(key);
    } else {
      target.properties[key] = {
        ...object,
        title: `${key}.title`,
        ...(hasDescription ? { description: `${key}.description` } : {}),
      };
      target.ui[key] = ui;
    }
  };

  const copyRefs = (fragment: any, available: Record<string, any>) => {
    const json = JSON.stringify(fragment);
    for (const match of json.matchAll(/#\/definitions\/([A-Za-z0-9_]+)/g)) {
      const name = match[1];
      if (!definitions[name] && available[name]) {
        definitions[name] = available[name];
        copyRefs(available[name], available);
      }
    }
  };

  const addStandardSection = (
    page: Page,
    section: Section & { kind: 'standard' },
    stepKey: string,
    step: { properties: any; ui: any; required: string[] },
  ) => {
    const number = numbers[section.id];
    const label = STANDARD_SECTIONS[section.standard]?.label ?? section.standard;
    usedKeys.add(section.standard);
    const ref =
      page.kind === 'standard' && page.standard !== 'applicant_info' ? reference?.standard[page.standard] : null;
    const refSection = ref?.schema?.properties?.[section.standard];

    fields.push({
      number,
      kind: 'standard_section',
      label,
      path: `${stepKey}.${section.standard}`,
      type: 'Vakio-osio',
      value_type: null,
      required: false,
      conditional: section.conditional,
      notes: section.changes,
      avus2: null,
    });
    if (section.conditional) notes.push(`${number} ${label}: ehdollinen, ehto annetaan erikseen`);
    if (section.changes) note(number, label, `muutokset: ${section.changes}`);
    if (hasText(section.replacement)) note(number, label, 'vakioteksti korvataan (ks. translation.json)');

    if (!refSection) {
      note(number, label, 'vakio-osion määrittely puuttuu viitelomakkeelta, lisää käsin');
      return;
    }

    const schema = structuredClone(refSection);
    const ui = structuredClone(ref?.uiSchema?.[section.standard] ?? {});
    copyRefs(schema, ref?.definitions ?? {});

    if (section.standard === 'attachments_section') {
      const keep = new Set([...ATTACHMENT_SECTION_FIXED, ...(section.attachments ?? [])]);
      Object.keys(schema.properties ?? {}).forEach((key) => {
        if (!keep.has(key) && (key in STANDARD_ATTACHMENTS || !ATTACHMENT_SECTION_FIXED.includes(key))) {
          delete schema.properties[key];
          delete ui[key];
        }
      });
      if (Array.isArray(schema.required)) schema.required = schema.required.filter((key: string) => keep.has(key));
      (section.attachments ?? []).forEach((key) => {
        fields.push({
          number,
          kind: 'standard_attachment',
          label: STANDARD_ATTACHMENTS[key] ?? key,
          path: `${stepKey}.attachments_section.${key}`,
          type: 'Vakioliite',
          value_type: null,
          required: true,
          conditional: false,
          notes: '',
          avus2: null,
        });
      });
    }

    const extra: any = {};
    const extraUi: any = {};
    const descriptionKey = `${section.standard}.form_description`;
    if (hasText(section.replacement)) {
      addText(`${section.standard}.description`, section.replacement);
      schema.description = `${section.standard}.description`;
    }
    if (addText(descriptionKey, section.description)) {
      const { schema: p, ui: pu } = paragraph(descriptionKey);
      if (addText(`${section.standard}_form_description.tooltip`, section.tooltip)) {
        pu['ui:options'] = tooltipOptions(`${section.standard}_form_description`);
        translations[`${section.standard}_form_description.title`] = { fi: label, sv: label, en: label };
      }
      extra[`${section.standard}_form_description`] = p;
      extraUi[`${section.standard}_form_description`] = pu;
    } else if (hasText(section.tooltip)) {
      note(number, label, `tooltip: ${section.tooltip.fi}`);
    }

    schema.properties = { ...extra, ...(schema.properties ?? {}) };
    step.properties[section.standard] = schema;
    step.ui[section.standard] = { ...extraUi, ...ui };
  };

  const pageDescription = (page: Page, stepKey: string, step: { properties: any; ui: any }) => {
    if (!hasText(page.description)) return;
    const firstSection = Object.keys(step.properties)[0];
    if (!firstSection) return;
    const key = `${stepKey}_description`;
    addText(`${stepKey}.description`, page.description);
    const { schema, ui } = paragraph(`${stepKey}.description`);
    step.properties[firstSection].properties = { [key]: schema, ...step.properties[firstSection].properties };
    step.ui[firstSection] = { [key]: ui, ...step.ui[firstSection] };
  };

  const stepOrder: string[] = [];

  spec.pages.forEach((page) => {
    const pageNumber = numbers[page.id];

    if (page.kind === 'standard' && page.standard === 'applicant_info') {
      if (page.changes) note(pageNumber, STANDARD_PAGES.applicant_info.label, `muutokset: ${page.changes}`);
      return;
    }

    const stepKey =
      page.kind === 'standard'
        ? STANDARD_STEP_KEYS[page.standard]
        : `${uniqueKey(page.key ? page.key.replace(/_step$/, '') : page.title.fi, `page_${pageNumber}`)}_step`;
    usedKeys.add(stepKey);
    const pageLabel = page.kind === 'standard' ? STANDARD_PAGES[page.standard].label : page.title.fi;

    if (page.kind === 'custom') {
      addText(`${stepKey}.title`, page.title);
      if (page.conditional) notes.push(`${pageNumber} ${pageLabel}: ehdollinen sivu, ehto annetaan erikseen`);
    } else if (page.changes) {
      note(pageNumber, pageLabel, `muutokset: ${page.changes}`);
    }

    const step = { properties: {} as any, ui: {} as any, required: [] as string[] };

    page.sections.forEach((section) => {
      if (section.kind === 'standard') {
        addStandardSection(page, section, stepKey, step);
        return;
      }
      const number = numbers[section.id];
      const sectionBase = uniqueKey(
        section.key ? section.key.replace(/_section$/, '') : section.title.fi,
        `section_${number.replace(/\./g, '_')}`,
      );
      const key = `${sectionBase}_section`;
      usedKeys.add(key);
      addText(`${key}.title`, section.title);
      const hasDescription = addText(`${key}.description`, section.description);
      const path = `${stepKey}.${key}`;
      fields.push({
        number,
        kind: 'section',
        label: section.title.fi,
        path,
        type: 'Väliotsikko',
        value_type: null,
        required: false,
        conditional: section.conditional,
        notes: section.notes,
        avus2: null,
      });
      if (section.conditional) notes.push(`${number} ${section.title.fi}: ehdollinen, ehto annetaan erikseen`);
      if (section.notes) note(number, section.title.fi, section.notes);

      const inner = { properties: {} as any, ui: {} as any, required: [] as string[] };
      section.elements.forEach((element) => {
        if (element.kind === 'group') addGroup(element, path, inner);
        else addLeaf(element, path, inner, false);
      });
      step.properties[key] = {
        type: 'object',
        title: `${key}.title`,
        ...(hasDescription ? { description: `${key}.description` } : {}),
        ...(inner.required.length ? { required: inner.required } : {}),
        properties: inner.properties,
      };
      step.ui[key] = inner.ui;
    });

    pageDescription(page, stepKey, step);
    definitions[stepKey] = { type: 'object', properties: step.properties };
    properties[stepKey] = { title: `${stepKey}.title`, type: 'object', $ref: `#/definitions/${stepKey}` };
    uiSchema[stepKey] = step.ui;
    stepOrder.push(stepKey);
  });

  // Resolve sum sources once all paths are known.
  sums.forEach(({ ui, element, number }) => {
    const sources = (element.sumOf ?? '')
      .split(/[+,]/)
      .map((part) => part.trim())
      .filter(Boolean);
    ui['ui:options'].sourceFields = sources.map((source) => pathsByNumber[source]).filter(Boolean);
    const missing = sources.filter((source) => !pathsByNumber[source]);
    if (missing.length) note(number, element.title.fi, `summan kenttiä ei löydy: ${missing.join(', ')}`);
  });

  const { basic } = spec;
  addText('form_title', basic.name);
  const actingYears = parseYears(basic.actingYears);
  const [applicationOpen, applicationClose] = parsePeriod(basic.applicationPeriod);
  const settings = {
    title: basic.name.fi,
    description: basic.description,
    form_identifier: formIdentifier(basic.name.fi),
    // The Avustus2 application type code is not part of the specification.
    application_type: '',
    application_type_id: Number((basic.formId ?? '').replace(/\D/g, '')) || null,
    application_industry: basic.industry,
    application_open: applicationOpen,
    application_close: applicationClose,
    applicant_types: basic.applicantTypes,
    subvention_type: basic.subventionTypes.map((id) => Number(id)),
    target_group: basic.targetGroup,
    acting_years: actingYears,
    continuous: basic.continuous ?? false,
    disable_copy: basic.disableCopy ?? false,
  };

  // Mapping draft: custom questions in field order.
  const mapping: Record<string, any> = {};
  let index = 0;
  const repeating = new Map<string, any>();
  fields.forEach((field) => {
    if (!field.avus2 || !field.value_type) return;
    const groupMatch = field.path.match(/^(.*)\[\]\.([^.]+)$/);
    if (groupMatch) {
      const [, groupPath, childKey] = groupMatch;
      let entry = repeating.get(groupPath);
      if (!entry) {
        entry = { datasource: 'form_data', source: groupPath, mapping_type: 'multiple_values', data: {} };
        repeating.set(groupPath, entry);
        mapping[`compensation.customQuestionsInfo.customQuestionsArray.${index}.n`] = entry;
        index += 1;
      }
      entry.data[childKey] = { ID: field.avus2.ID, label: field.label, value: '', valueType: field.value_type };
      return;
    }
    mapping[`compensation.customQuestionsInfo.customQuestionsArray.${index}`] = {
      datasource: 'form_data',
      source: field.path,
      mapping_type: 'default',
      data: { ID: field.avus2.ID, label: field.label, value: '', valueType: field.value_type },
    };
    index += 1;
  });

  notes.unshift('settings.json: application_type on Avustus2:n hakemustyyppikoodi, täytä se käsin.');
  if (basic.actingYears && !actingYears.length) notes.unshift(`Toimintavuodet: ${basic.actingYears}`);
  if (basic.applicationPeriod && !applicationClose) notes.unshift(`Hakuaika: ${basic.applicationPeriod}`);
  if (basic.subventionNotes) notes.unshift(`Avustuslajien lisätiedot: ${basic.subventionNotes}`);
  if (basic.avus2Base) notes.unshift(`Avustus2-pohja: ${basic.avus2Base}`);
  if (basic.tprServiceChannel) notes.unshift(`TPR service channel: ${basic.tprServiceChannel}`);
  if (basic.errandService) notes.unshift(`Errand service: ${basic.errandService}`);
  if (basic.avus2Only) notes.push(`Vain Avustus2:een tulevat kentät: ${basic.avus2Only}`);
  if (basic.conditions) notes.push(`Ehdot ja muut lisätiedot: ${basic.conditions}`);

  return {
    form: { name: basic.name, settings },
    fixtures: {
      schema: {
        definitions,
        description: '',
        title: 'form_title',
        type: 'object',
        properties: Object.fromEntries(stepOrder.map((key) => [key, properties[key]])),
      },
      uiSchema,
      translation: { translations },
      settings,
    },
    fields,
    mapping_draft: mapping,
    notes,
  };
};

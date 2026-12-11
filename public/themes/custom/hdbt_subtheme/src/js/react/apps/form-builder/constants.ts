import type {
  CustomPage,
  CustomSection,
  FieldElement,
  FieldType,
  GroupElement,
  InfoElement,
  LangText,
  Section,
  Specification,
  StandardPage,
  StandardPageKey,
  StandardSection,
} from './types';

export const emptyText = (): LangText => ({ fi: '', sv: '', en: '' });

export const newId = () => Math.random().toString(36).slice(2, 10);

type FieldTypeInfo = {
  label: string;
  help: string;
  uses: Array<'maxLength' | 'min' | 'max' | 'options' | 'sumOf'>;
  /** Avustus2 valueType for the mapping draft. */
  valueType: string;
};

export const FIELD_TYPES: Record<FieldType, FieldTypeInfo> = {
  text: {
    label: 'Lyhyt teksti',
    help: 'Yksirivinen tekstikenttä, esimerkiksi nimi tai osoite.',
    uses: ['maxLength'],
    valueType: 'string',
  },
  textarea: {
    label: 'Pitkä teksti',
    help: 'Monirivinen tekstialue, jonka alla näkyy merkkilaskuri.',
    uses: ['maxLength'],
    valueType: 'string',
  },
  integer: {
    label: 'Kokonaisluku',
    help: 'Numero ilman desimaaleja, esimerkiksi henkilömäärä.',
    uses: ['min', 'max'],
    valueType: 'int',
  },
  euro: {
    label: 'Euromäärä',
    help: 'Rahasumma tai muu luku, jossa voi olla desimaaleja.',
    uses: ['min', 'max'],
    valueType: 'double',
  },
  date: { label: 'Päivämäärä', help: 'Päivämäärä kalenterivalitsimella.', uses: [], valueType: 'datetime' },
  yesno: { label: 'Kyllä/Ei', help: 'Kaksi vaihtoehtoa painikkeina.', uses: [], valueType: 'bool' },
  radio: {
    label: 'Valinta',
    help: 'Hakija valitsee yhden näkyvillä olevista vaihtoehdoista. Sopii 2–6 vaihtoehdolle.',
    uses: ['options'],
    valueType: 'string',
  },
  select: {
    label: 'Pudotusvalikko',
    help: 'Hakija valitsee yhden vaihtoehdon listasta. Sopii pitkille listoille.',
    uses: ['options'],
    valueType: 'string',
  },
  multiselect: {
    label: 'Monivalinta',
    help: 'Hakija voi valita useamman vaihtoehdon.',
    uses: ['options'],
    valueType: 'string',
  },
  checkbox: {
    label: 'Rasti ruutuun',
    help: 'Yksi valintaruutu, esimerkiksi vakuutus tai kriteerin täyttyminen.',
    uses: [],
    valueType: 'bool',
  },
  sum: {
    label: 'Summa',
    help: 'Laskee yhteen muiden kenttien luvut. Hakija ei täytä kenttää.',
    uses: ['sumOf'],
    valueType: 'double',
  },
  attachment: { label: 'Liite', help: 'Yhden tiedoston lataus.', uses: [], valueType: 'string' },
};

export const INDUSTRY_NAMES: Record<string, string> = {
  KASKO: 'Kasvatus ja koulutus',
  KYMP: 'Kaupunkiympäristö',
  KANSLIA: 'Keskushallinto',
  KUVA: 'Kulttuuri ja vapaa-aika',
  TYPA: 'Työllisyyspalvelujen liikelaitos',
  SOTE: 'Sosiaali- ja terveys',
  PEL: 'Pelastus',
};

export const STANDARD_PAGES: Record<StandardPageKey, { label: string; help: string }> = {
  applicant_info: {
    label: 'Hakijan tiedot',
    help: 'Sivu on sama kaikilla lomakkeilla. Sisältö riippuu Perustiedoissa valituista hakijatyypeistä.',
  },
  grant_info: {
    label: 'Avustustiedot',
    help: 'Valitse sivulle tarvittavat vakio-osiot. Lomakkeen omia osioita voi lisätä vakio-osioiden väliin.',
  },
  budget: {
    label: 'Talousarvio',
    help: 'Talousarvion tulot ja menot ovat vakio-osioita. Kirjoita lomakekohtainen ohje, esimerkiksi sallitut menolajit, sivun ohjeeseen.',
  },
  attachments: {
    label: 'Lisätiedot ja liitteet',
    help: 'Valitse tarvittavat vakioliitteet. Lomakkeen omat liitteet lisätään kenttinä, joiden tyyppi on Liite.',
  },
};

/** Standard sections per standard page, in their usual order. */
export const STANDARD_SECTIONS: Record<string, { page: StandardPageKey; label: string }> = {
  acting_year_section: { page: 'grant_info', label: 'Vuosi, jolle haen avustusta' },
  subventions_section: { page: 'grant_info', label: 'Avustuslajit ja haettava summa' },
  purpose_section: { page: 'grant_info', label: 'Käyttötarkoitus' },
  other_compensations_section: { page: 'grant_info', label: 'Muut samaan tarkoitukseen myönnetyt avustukset' },
  other_applied_compensations_section: { page: 'grant_info', label: 'Muut samaan tarkoitukseen haetut avustukset' },
  city_benefits_loans_section: { page: 'grant_info', label: 'Kaupungilta saadut lainat ja takaukset' },
  city_premises_benefits_section: { page: 'grant_info', label: 'Kaupungilta saatu tiloihin liittyvä tuki' },
  prior_benefits_usage_section: { page: 'grant_info', label: 'Edellisen avustuksen käyttöselvitys' },
  income_section: { page: 'budget', label: 'Tulot' },
  expenditure_section: { page: 'budget', label: 'Menot' },
  additional_information_section: { page: 'attachments', label: 'Lisätietoja hakemukseen liittyen' },
  attachments_section: { page: 'attachments', label: 'Liitteet' },
};

/** Standard attachments in the attachments section. */
export const STANDARD_ATTACHMENTS: Record<string, string> = {
  community_rules: 'Yhteisön säännöt',
  confirmed_financial_statements: 'Vahvistettu tilinpäätös (edelliseltä päättyneeltä tilikaudelta)',
  confirmed_annual_report: 'Vahvistettu toimintakertomus (edelliseltä päättyneeltä tilikaudelta)',
  confirmed_audit_report: 'Vahvistettu tilin- tai toiminnantarkastuskertomus (edelliseltä päättyneeltä tilikaudelta)',
  minutes_of_the_annual_meeting:
    'Vuosikokouksen pöytäkirja, jossa on vahvistettu edellisen päättyneen tilikauden tilinpäätös',
  action_plan: 'Toimintasuunnitelma (sille vuodelle, jolle haet avustusta)',
  budget: 'Talousarvio (sille vuodelle, jolle haet avustusta)',
};

/** Parts of the attachments section that are always included. */
export const ATTACHMENT_SECTION_FIXED = [
  'required_attachments_help',
  'multiple_attachments_help',
  'formerly_provided_attachments_help',
  'cant_view_after_help',
  'further_clarification',
  'other_attachment_fieldset',
];

export const newStandardSection = (standard: string): StandardSection => ({
  id: newId(),
  kind: 'standard',
  standard,
  conditional: false,
  changes: '',
  description: emptyText(),
  tooltip: emptyText(),
  replacement: emptyText(),
  ...(standard === 'attachments_section' ? { attachments: Object.keys(STANDARD_ATTACHMENTS) } : {}),
});

export const newCustomSection = (): CustomSection => ({
  id: newId(),
  kind: 'custom',
  title: emptyText(),
  description: emptyText(),
  conditional: false,
  notes: '',
  elements: [],
});

export const newField = (): FieldElement => ({
  id: newId(),
  kind: 'field',
  type: 'text',
  title: emptyText(),
  description: emptyText(),
  tooltip: emptyText(),
  required: false,
  conditional: false,
  notes: '',
  maxLength: null,
  min: null,
  max: null,
  options: [],
  sumOf: '',
});

export const newInfo = (): InfoElement => ({
  id: newId(),
  kind: 'info',
  title: emptyText(),
  text: emptyText(),
  highlighted: false,
  conditional: false,
  notes: '',
});

export const newGroup = (): GroupElement => ({
  id: newId(),
  kind: 'group',
  title: emptyText(),
  description: emptyText(),
  repeating: false,
  inline: false,
  minItems: null,
  maxItems: null,
  addText: emptyText(),
  conditional: false,
  notes: '',
  elements: [],
});

export const newStandardPage = (standard: StandardPageKey, sections: Section[] = []): StandardPage => ({
  id: newId(),
  kind: 'standard',
  standard,
  changes: '',
  description: emptyText(),
  sections,
});

export const newCustomPage = (): CustomPage => ({
  id: newId(),
  kind: 'custom',
  title: emptyText(),
  description: emptyText(),
  conditional: false,
  sections: [newCustomSection()],
});

export const newSpecification = (): Specification => ({
  version: 1,
  basic: {
    formId: '',
    name: emptyText(),
    ordererName: '',
    ordererEmail: '',
    description: '',
    industry: '',
    targetGroup: null,
    applicantTypes: [],
    actingYears: '',
    applicationPeriod: '',
    continuous: null,
    disableCopy: null,
    avus2Base: '',
    tprServiceChannel: '',
    errandService: '',
    subventionTypes: [],
    subventionNotes: '',
    avus2Only: '',
    conditions: '',
  },
  pages: [
    newStandardPage('applicant_info'),
    newStandardPage(
      'grant_info',
      [
        'acting_year_section',
        'subventions_section',
        'purpose_section',
        'other_compensations_section',
        'other_applied_compensations_section',
      ].map(newStandardSection),
    ),
    newCustomPage(),
    newStandardPage('budget', ['income_section', 'expenditure_section'].map(newStandardSection)),
    newStandardPage('attachments', ['additional_information_section', 'attachments_section'].map(newStandardSection)),
  ],
});

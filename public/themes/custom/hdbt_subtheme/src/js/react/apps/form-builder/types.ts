export type Lang = 'fi' | 'sv' | 'en';
export type LangText = { fi: string; sv: string; en: string };

export type FieldType =
  | 'text'
  | 'textarea'
  | 'integer'
  | 'euro'
  | 'date'
  | 'yesno'
  | 'radio'
  | 'select'
  | 'multiselect'
  | 'checkbox'
  | 'sum'
  | 'attachment';

type ElementBase = {
  id: string;
  /** Technical name. Derived from the Finnish title when empty. */
  key?: string;
  title: LangText;
  conditional: boolean;
  notes: string;
};

export type FieldElement = ElementBase & {
  kind: 'field';
  type: FieldType;
  required: boolean;
  description: LangText;
  tooltip: LangText;
  maxLength?: number | null;
  min?: number | null;
  max?: number | null;
  options: LangText[];
  /** Summa: element numbers separated by "+", e.g. "3.1.4.1 + 3.1.4.2". */
  sumOf?: string;
};

export type InfoElement = ElementBase & {
  kind: 'info';
  text: LangText;
  highlighted: boolean;
};

export type GroupElement = ElementBase & {
  kind: 'group';
  description: LangText;
  repeating: boolean;
  inline: boolean;
  minItems?: number | null;
  maxItems?: number | null;
  addText: LangText;
  elements: Array<FieldElement | InfoElement>;
};

export type Element = FieldElement | InfoElement | GroupElement;

export type CustomSection = {
  id: string;
  kind: 'custom';
  key?: string;
  title: LangText;
  description: LangText;
  conditional: boolean;
  notes: string;
  elements: Element[];
};

export type StandardSection = {
  id: string;
  kind: 'standard';
  standard: string;
  conditional: boolean;
  changes: string;
  description: LangText;
  tooltip: LangText;
  replacement: LangText;
  /** Attachments section only: chosen standard attachments. */
  attachments?: string[];
};

export type Section = CustomSection | StandardSection;

export type StandardPageKey = 'applicant_info' | 'grant_info' | 'budget' | 'attachments';

export type CustomPage = {
  id: string;
  kind: 'custom';
  key?: string;
  title: LangText;
  description: LangText;
  conditional: boolean;
  sections: Section[];
};

export type StandardPage = {
  id: string;
  kind: 'standard';
  standard: StandardPageKey;
  changes: string;
  description: LangText;
  sections: Section[];
};

export type Page = CustomPage | StandardPage;

export type BasicInfo = {
  /** Application type id, e.g. "80" for ID80. */
  formId: string;
  name: LangText;
  ordererName: string;
  ordererEmail: string;
  description: string;
  industry: string;
  targetGroup: number | null;
  applicantTypes: string[];
  actingYears: string;
  applicationPeriod: string;
  continuous: boolean | null;
  disableCopy: boolean | null;
  avus2Base: string;
  tprServiceChannel: string;
  errandService: string;
  subventionTypes: string[];
  subventionNotes: string;
  avus2Only: string;
  conditions: string;
};

export type Specification = {
  version: 1;
  basic: BasicInfo;
  pages: Page[];
};

export type Option = { id: string; label: string; labels?: Record<string, string> };

export type Reference = {
  standard: Record<
    'grant_info' | 'budget' | 'attachments',
    {
      step: string;
      form: string;
      // biome-ignore lint/suspicious/noExplicitAny: JSON schema fragments.
      schema: any;
      // biome-ignore lint/suspicious/noExplicitAny: JSON schema fragments.
      definitions: Record<string, any>;
      // biome-ignore lint/suspicious/noExplicitAny: JSON schema fragments.
      uiSchema: any;
    }
  >;
  translations: Record<string, Partial<LangText>>;
  subvention_types: Option[];
  applicant_types: Option[];
  industries: string[];
  target_groups: Array<{ id: number; label: string }>;
};

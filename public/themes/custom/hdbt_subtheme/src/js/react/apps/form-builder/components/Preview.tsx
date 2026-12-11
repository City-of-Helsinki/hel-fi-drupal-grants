// biome-ignore-all lint/suspicious/noExplicitAny: Schema fragments are untyped JSON.
import Form, { getDefaultRegistry } from '@rjsf/core';
import type { RegistryWidgetsType } from '@rjsf/utils';
import { customizeValidator } from '@rjsf/validator-ajv8';
import i18next from 'i18next';
import { atom, createStore, Provider } from 'jotai';
import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { ActingYear } from '../../forms-app/components/Fields/ActingYear';
import { ComputedSum } from '../../forms-app/components/Fields/ComputedSum';
import { GrantDurationRadio } from '../../forms-app/components/Fields/GrantDurationRadio';
import { SubventionTable } from '../../forms-app/components/Fields/SubventionTable';
import { SumMatchStatus } from '../../forms-app/components/Fields/SumMatchStatus';
import { TextParagraph } from '../../forms-app/components/Fields/TextParagraph';
import { FileInput } from '../../forms-app/components/FileInput';
import { Stepper } from '../../forms-app/components/Stepper';
import {
  AddressSelect,
  BankAccountSelect,
  CheckboxWidget,
  CommunityOfficialsSelect,
  DateWidget,
  RadioWidget,
  SelectWidget,
  TextArea,
  TextInput,
} from '../../forms-app/components/Input';
import {
  ArrayFieldTemplate,
  FieldTemplate,
  ObjectFieldTemplate,
  RemoveButtonTemplate,
} from '../../forms-app/components/Templates';
import { useTranslateData } from '../../forms-app/hooks/useTranslateData';
import {
  formDataAtomRef,
  formStepsAtom,
  getCurrentStepAtom,
  initializeFormAtom,
  setStepAtom,
} from '../../forms-app/store';
import type { Lang, LangText } from '../types';

const widgets: RegistryWidgetsType = {
  address: AddressSelect,
  bank_account: BankAccountSelect,
  community_officials: CommunityOfficialsSelect,
  DateWidget,
  EmailWidget: TextInput,
  RadioWidget,
  SelectWidget,
  TextareaWidget: TextArea,
  TextWidget: TextInput,
  CheckboxWidget,
};

const Empty = () => null;

const ADDRESSES = [
  { address_id: '1', street: 'Esimerkkikatu 1', postCode: '00100', city: 'Helsinki', country: 'Suomi' },
];
const BANK_ACCOUNTS = [{ bankAccount: 'FI00 1234 5600 0007 85', confirmationFile: '', bank_account_id: '1' }];
const OFFICIALS = [
  { official_id: '1', name: 'Maija Esimerkki', role: '1', email: 'maija@example.com', phone: '0401234567' },
  { official_id: '2', name: 'Matti Esimerkki', role: '3', email: 'matti@example.com', phone: '0407654321' },
];

/**
 * Example applicant profiles. The applicant type is derived from which of
 * these fields are set, so each type has its own profile.
 */
const EXAMPLE_PROFILES: Record<string, any> = {
  registered_community: {
    companyName: 'Esimerkkiyhdistys ry',
    companyNameShort: 'EY ry',
    companyHome: 'Helsinki',
    companyHomePage: 'www.example.com',
    businessId: '1234567-8',
    registrationDate: '2000-01-01',
    foundingYear: '2000',
    officials: OFFICIALS,
    addresses: ADDRESSES,
    bankAccounts: BANK_ACCOUNTS,
  },
  unregistered_community: {
    companyName: 'Esimerkkiryhmä',
    officials: OFFICIALS,
    addresses: ADDRESSES,
    bankAccounts: BANK_ACCOUNTS,
  },
  private_person: {
    firstName: 'Maija',
    lastName: 'Esimerkki',
    socialSecurityNumber: '010100A000X',
    email: 'maija@example.com',
    phone_number: '0401234567',
    addresses: ADDRESSES,
    bankAccounts: BANK_ACCOUNTS,
  },
};

/** Marks steps and sections the way forms-app expects them. */
const markSteps = (schema: any) => {
  const copy = structuredClone(schema);
  Object.keys(copy.properties ?? {}).forEach((key) => {
    copy.properties[key]._step = key;
  });
  Object.entries(copy.definitions ?? {}).forEach(([key, definition]: [string, any]) => {
    if (key.startsWith('_')) return;
    Object.values(definition.properties ?? {}).forEach((section: any) => {
      if (section?.type === 'object') section._isSection = true;
    });
  });
  return copy;
};

class PreviewBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { error: Error | null; key: string }
> {
  state = { error: null as Error | null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(props: { resetKey: string }, state: { key: string }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  render() {
    if (this.state.error) {
      return (
        <div className='form-builder__preview-error'>
          Esikatselua ei voitu näyttää: {this.state.error.message}. Muokkaa sivua, niin esikatselu yritetään uudelleen.
        </div>
      );
    }
    return this.props.children;
  }
}

const PreviewForm = ({
  schema,
  uiSchema,
  stepRef,
  applicantType,
}: {
  schema: any;
  uiSchema: any;
  applicantType: string;
  /** Id of the current step, kept over language changes. */
  stepRef: { current: string | null };
}) => {
  const translated = useTranslateData({ schema: markSteps(schema), ui_schema: uiSchema });
  const [formData, setFormData] = useState<any>({});
  // The stepper validates the form when the step changes. The preview does not
  // need validation, so it gets no form reference.
  const formRef = useRef<Form>(null);

  const store = useMemo(() => {
    const created = createStore();
    created.set(formDataAtomRef, atom<any>({}));
    created.set(initializeFormAtom, {
      applicationNumber: 'preview',
      grants_profile: EXAMPLE_PROFILES[applicantType] ?? EXAMPLE_PROFILES.registered_community,
      persistedData: {},
      schema: translated.schema,
      // Example values for fields that read the form settings.
      settings: {
        acting_years: [new Date().getFullYear(), new Date().getFullYear() + 1],
        applicant_type: applicantType,
      } as any,
      status: 'DRAFT',
      subventionFields: [],
      sumMatchRules: [],
      requiredFileFields: [],
      token: '',
      translations: {} as any,
      ui_schema: translated.ui_schema,
    } as any);
    const steps = Array.from(created.get(formStepsAtom)?.entries() ?? []);
    const index = steps.find(([, step]) => step.id === stepRef.current)?.[0];
    if (index !== undefined) created.set(setStepAtom, index);
    return created;
  }, [translated, stepRef, applicantType]);

  useEffect(
    () =>
      store.sub(getCurrentStepAtom, () => {
        stepRef.current = store.get(getCurrentStepAtom)[1].id;
      }),
    [store, stepRef],
  );

  return (
    <Provider store={store}>
      <Stepper formRef={formRef} />
      <Form
        className='grants-form'
        experimental_defaultFormStateBehavior={{ allOf: 'populateDefaults' }}
        fields={{
          ...getDefaultRegistry().fields,
          actingYear: ActingYear,
          atvFile: FileInput,
          grantDuration: GrantDurationRadio,
          subventionTable: SubventionTable,
          computedSum: ComputedSum,
          sumMatchStatus: SumMatchStatus,
          textParagraph: TextParagraph,
        }}
        formData={formData}
        liveValidate={false}
        noHtml5Validate
        onChange={(data) => setFormData(data.formData)}
        schema={translated.schema}
        showErrorList={false}
        templates={{
          ArrayFieldTemplate,
          ButtonTemplates: {
            RemoveButton: RemoveButtonTemplate,
            SubmitButton: Empty,
            MoveDownButton: Empty,
            MoveUpButton: Empty,
          },
          FieldErrorTemplate: Empty,
          FieldTemplate,
          ObjectFieldTemplate,
        }}
        uiSchema={{ ...translated.ui_schema, 'ui:globalOptions': { label: false } }}
        validator={customizeValidator({
          customFormats: { 'decimal-number': /^-?[0-9]+(,[0-9]+)?$/, year: /^[0-9]{4}$/ },
        })}
        widgets={widgets}
      />
    </Provider>
  );
};

/**
 * Renders the generated form with the forms-app components and stepper.
 */
export const Preview = ({
  schema,
  uiSchema,
  translations,
  lang,
  applicantType,
}: {
  schema: any;
  uiSchema: any;
  translations: Record<string, Partial<LangText>>;
  lang: Lang;
  applicantType: string;
}) => {
  const stepRef = useRef<string | null>(null);

  // Load translations before rendering, so the schema is translated with them.
  const version = useMemo(() => {
    (['fi', 'sv', 'en'] as Lang[]).forEach((code) => {
      const bundle: Record<string, string> = {};
      Object.entries(translations).forEach(([key, value]) => {
        const text = value?.[code] || value?.fi;
        if (text) bundle[key] = text;
      });
      i18next.addResourceBundle(code, 'translation', bundle, true, true);
    });
    i18next.changeLanguage(lang);
    return JSON.stringify([schema, uiSchema, translations, lang, applicantType]);
  }, [schema, uiSchema, translations, lang, applicantType]);

  return (
    <PreviewBoundary resetKey={version}>
      <PreviewForm key={version} schema={schema} uiSchema={uiSchema} stepRef={stepRef} applicantType={applicantType} />
    </PreviewBoundary>
  );
};

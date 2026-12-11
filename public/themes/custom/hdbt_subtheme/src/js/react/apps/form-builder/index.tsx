import i18next from 'i18next';
import { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { initReactI18next } from 'react-i18next';
import { fetchReference, type StoredData } from './api';
import { readBasicInfo } from './basicInfo';
import { Editor } from './components/Editor';
import { addApplicantInfoStep } from '../forms-app/utils';
import { Preview } from './components/Preview';
import { newSpecification } from './constants';
import { generate } from './generate';
import type { Lang, LangText, Reference, Specification } from './types';

i18next.use(initReactI18next).init({
  fallbackLng: 'fi',
  lng: 'fi',
  resources: { fi: { translation: {} }, sv: { translation: {} }, en: { translation: {} } },
  parseMissingKeyHandler: (_key: string) => null,
  returnNull: true,
});

/**
 * The builder, embedded in the form specification's Drupal form.
 *
 * The pages and the generated fixtures are kept in a hidden field, which is
 * saved together with the basic information fields.
 */
const BuilderApp = ({ input }: { input: HTMLInputElement }) => {
  const [reference, setReference] = useState<Reference | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = input.form;
  const readOnly = drupalSettings.grants_form_builder.read_only;

  const [initial] = useState<Specification>(() => {
    const spec = newSpecification();
    try {
      const stored: Partial<StoredData> = JSON.parse(input.value || '{}');
      if (stored.specification?.pages?.length) return { ...spec, pages: stored.specification.pages };
    } catch {
      // Start from the default pages.
    }
    return spec;
  });
  const [pages, setPages] = useState(initial.pages);

  const readBasic = useCallback(() => readBasicInfo(form), [form]);

  useEffect(() => {
    fetchReference()
      .then(setReference)
      .catch((e) => setError(`Rakentajan tietojen lataus epäonnistui: ${e.message}`));
  }, []);

  // Write the pages and the fixtures generated from them to the hidden field
  // when the form is submitted, so the basic information is up to date too.
  useEffect(() => {
    if (!form || !reference || readOnly) return;
    const write = () => {
      const spec = { ...initial, basic: readBasic(), pages };
      const data: StoredData = {
        specification: { version: spec.version, pages },
        generated: generate(spec, reference),
      };
      input.value = JSON.stringify(data);
    };
    write();
    form.addEventListener('submit', write);
    return () => form.removeEventListener('submit', write);
  }, [form, input, initial, pages, reference, readBasic, readOnly]);

  // Warn about leaving with unsaved changes in the builder.
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty || !form) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    const clear = () => window.removeEventListener('beforeunload', warn);
    window.addEventListener('beforeunload', warn);
    form.addEventListener('submit', clear);
    return () => {
      clear();
      form.removeEventListener('submit', clear);
    };
  }, [dirty, form]);

  if (error) return <div className='messages messages--error'>{error}</div>;
  if (!reference) return <p>Ladataan rakentajaa…</p>;

  return (
    <Editor
      initial={initial}
      readOnly={readOnly}
      onChange={(spec) => {
        setPages(spec.pages);
        setDirty(true);
      }}
    />
  );
};

const LANGS: Lang[] = ['fi', 'sv', 'en'];
const LANG_NAMES: Record<Lang, string> = { fi: 'Suomi', sv: 'Svenska', en: 'English' };
const APPLICANT_TYPES: Record<string, string> = {
  registered_community: 'Rekisteröity yhteisö',
  unregistered_community: 'Rekisteröitymätön yhteisö tai ryhmä',
  private_person: 'Yksityishenkilö',
};

/**
 * The saved form shown as applicants will see it, one page at a time.
 */
const PreviewApp = () => {
  const settings = drupalSettings.grants_form_builder_preview;
  const [lang, setLang] = useState<Lang>('fi');
  const types = settings.applicant_types?.length ? settings.applicant_types : ['registered_community'];
  const [applicantType, setApplicantType] = useState(types[0]);
  const name = settings.name[lang] || settings.name.fi;

  // The applicant information step is added the same way as in the real form,
  // based on the chosen applicant type.
  const [schema, uiSchema] = useMemo(
    () =>
      settings.schema
        ? addApplicantInfoStep(settings.schema, settings.uiSchema ?? {}, applicantType)
        : [settings.schema, settings.uiSchema],
    [settings, applicantType],
  );
  const translations = settings.translations as Record<string, Partial<LangText>>;

  return (
    <div className='form-builder-preview'>
      <div className='form-builder-preview__toolbar'>
        {types.length > 1 && (
          <span className='form-builder-preview__langs'>
            {types.map((type) => (
              <button
                key={type}
                type='button'
                className={applicantType === type ? 'is-active' : ''}
                aria-pressed={applicantType === type}
                onClick={() => setApplicantType(type)}
              >
                {APPLICANT_TYPES[type] ?? type}
              </button>
            ))}
          </span>
        )}
        <span className='form-builder-preview__langs'>
          {LANGS.map((code) => (
            <button
              key={code}
              type='button'
              className={lang === code ? 'is-active' : ''}
              aria-pressed={lang === code}
              lang={code}
              onClick={() => setLang(code)}
            >
              {LANG_NAMES[code]}
            </button>
          ))}
        </span>
      </div>

      <h1>{name}</h1>

      {Object.keys(settings.schema?.properties ?? {}).length === 0 ? (
        <p>Määrittelyssä ei ole vielä sivuja. Lisää sivut rakentajassa ja tallenna määrittely.</p>
      ) : (
        <Preview
          schema={schema}
          uiSchema={uiSchema}
          translations={translations}
          lang={lang}
          applicantType={applicantType}
        />
      )}
    </div>
  );
};

const builderRoot = document.getElementById('grants-form-builder');
const dataInput = document.getElementById('grants-form-builder-data');
if (builderRoot && dataInput instanceof HTMLInputElement) {
  createRoot(builderRoot).render(
    <StrictMode>
      <BuilderApp input={dataInput} />
    </StrictMode>,
  );
}

const previewRoot = document.getElementById('grants-form-builder-preview');
if (previewRoot) {
  createRoot(previewRoot).render(
    <StrictMode>
      <PreviewApp />
    </StrictMode>,
  );
}

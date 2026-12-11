import { type ReactNode, useState } from 'react';
import {
  emptyText,
  FIELD_TYPES,
  newCustomSection,
  newField,
  newGroup,
  newId,
  newInfo,
  newStandardSection,
  STANDARD_ATTACHMENTS,
  STANDARD_PAGES,
  STANDARD_SECTIONS,
} from '../constants';
import type {
  CustomSection,
  Element,
  FieldElement,
  FieldType,
  GroupElement,
  InfoElement,
  Page,
  Section,
  StandardSection,
} from '../types';
import { Check, CheckList, Choice, Help, LangFields, NumberField, TextField } from './Inputs';

type Numbers = Record<string, string>;

const move = <T,>(list: T[], index: number, delta: number) => {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
};

const withNewIds = <T extends { id: string }>(item: T): T => {
  const copy = structuredClone(item) as T & { elements?: Array<{ id: string }> };
  copy.id = newId();
  if ('key' in copy) delete (copy as { key?: string }).key;
  copy.elements?.forEach((child) => {
    child.id = newId();
  });
  return copy;
};

const Card = ({
  number,
  kind,
  title,
  children,
  actions,
  open,
  onToggle,
  variant,
}: {
  number: string;
  kind: string;
  title: string;
  children: ReactNode;
  actions: ReactNode;
  open: boolean;
  onToggle: () => void;
  variant?: string;
}) => (
  <div className={`form-builder__card${variant ? ` form-builder__card--${variant}` : ''}`}>
    <div className='form-builder__card-header'>
      <button type='button' className='form-builder__card-toggle' onClick={onToggle} aria-expanded={open}>
        <span className='form-builder__number'>{number}</span>
        <span className='form-builder__kind'>{kind}</span>
        <span className='form-builder__card-title'>{title || '(nimetön)'}</span>
      </button>
      <div className='form-builder__card-actions'>{actions}</div>
    </div>
    {open && <div className='form-builder__card-body'>{children}</div>}
  </div>
);

const ItemActions = ({
  onUp,
  onDown,
  onCopy,
  onRemove,
}: {
  onUp: () => void;
  onDown: () => void;
  onCopy?: () => void;
  onRemove: () => void;
}) => (
  <>
    <button type='button' title='Siirrä ylös' aria-label='Siirrä ylös' onClick={onUp}>
      ↑
    </button>
    <button type='button' title='Siirrä alas' aria-label='Siirrä alas' onClick={onDown}>
      ↓
    </button>
    {onCopy && (
      <button type='button' title='Kopioi' aria-label='Kopioi' onClick={onCopy}>
        ⧉
      </button>
    )}
    <button
      type='button'
      title='Poista'
      aria-label='Poista'
      onClick={() => {
        if (window.confirm('Poistetaanko elementti?')) onRemove();
      }}
    >
      ✕
    </button>
  </>
);

const useOpen = () => {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return {
    isOpen: (id: string) => open[id] ?? false,
    toggle: (id: string) => setOpen((state) => ({ ...state, [id]: !(state[id] ?? false) })),
    show: (id: string) => setOpen((state) => ({ ...state, [id]: true })),
  };
};

const CommonRows = ({
  element,
  onChange,
}: {
  element: Element | CustomSection;
  onChange: (element: Element | CustomSection) => void;
}) => (
  <>
    <Check
      label='Ehdollinen'
      help='Rastita, jos elementti näkyy tai on pakollinen vain tietyillä vastauksilla. Ehto annetaan erikseen.'
      checked={element.conditional}
      onChange={(value) => onChange({ ...element, conditional: value })}
    />
    <TextField
      label='Huomioitavaa'
      multiline
      help='Muu toteuttajan tarvitsema tieto. Jos kenttä on sama kuin olemassa olevalla lomakkeella, kirjoita "Sama kuin: lomakkeen nimi, kentän otsikko".'
      value={element.notes}
      onChange={(value) => onChange({ ...element, notes: value })}
    />
  </>
);

const FieldBody = ({ field, onChange }: { field: FieldElement; onChange: (field: FieldElement) => void }) => {
  const uses = FIELD_TYPES[field.type].uses;
  const set = <K extends keyof FieldElement>(key: K, value: FieldElement[K]) => onChange({ ...field, [key]: value });
  return (
    <>
      <Choice<FieldType>
        label='Tyyppi'
        value={field.type}
        options={Object.entries(FIELD_TYPES).map(([value, info]) => ({ value: value as FieldType, label: info.label }))}
        help={FIELD_TYPES[field.type].help}
        onChange={(value) => set('type', value || 'text')}
      />
      <LangFields label='Otsikko' value={field.title} onChange={(value) => set('title', value)} />
      <Check label='Pakollinen' checked={field.required} onChange={(value) => set('required', value)} />
      <div className='form-builder__row'>
        {uses.includes('maxLength') && (
          <NumberField label='Merkkiraja' value={field.maxLength} onChange={(value) => set('maxLength', value)} />
        )}
        {uses.includes('min') && (
          <NumberField label='Pienin arvo' value={field.min} onChange={(value) => set('min', value)} />
        )}
        {uses.includes('max') && (
          <NumberField label='Suurin arvo' value={field.max} onChange={(value) => set('max', value)} />
        )}
      </div>
      {uses.includes('sumOf') && (
        <TextField
          label='Laskee yhteen'
          help='Yhteenlaskettavien kenttien numerot plusmerkeillä, esimerkiksi 3.1.4.1 + 3.1.4.2.'
          value={field.sumOf ?? ''}
          onChange={(value) => set('sumOf', value)}
        />
      )}
      {uses.includes('options') && (
        <div className='form-builder__options'>
          <h4>Vaihtoehdot</h4>
          {field.options.map((option, index) => (
            <div key={`${field.id}-${index}`} className='form-builder__option'>
              <LangFields
                label={`Vaihtoehto ${String.fromCharCode(65 + index)}`}
                value={option}
                onChange={(value) =>
                  set(
                    'options',
                    field.options.map((item, i) => (i === index ? value : item)),
                  )
                }
              />
              <div className='form-builder__card-actions'>
                <ItemActions
                  onUp={() => set('options', move(field.options, index, -1))}
                  onDown={() => set('options', move(field.options, index, 1))}
                  onRemove={() =>
                    set(
                      'options',
                      field.options.filter((_item, i) => i !== index),
                    )
                  }
                />
              </div>
            </div>
          ))}
          <button
            type='button'
            className='button button--small form-builder__add'
            onClick={() => set('options', [...field.options, emptyText()])}
          >
            + Vaihtoehto
          </button>
        </div>
      )}
      <LangFields
        label='Ohje'
        multiline
        help='Näkyy kentän yläpuolella ja ohjaa täyttämisessä.'
        value={field.description}
        onChange={(value) => set('description', value)}
      />
      <LangFields
        label='Tooltip'
        multiline
        help='Näkyy, kun hakija painaa (i)-painiketta.'
        value={field.tooltip}
        onChange={(value) => set('tooltip', value)}
      />
      <CommonRows element={field} onChange={(value) => onChange(value as FieldElement)} />
    </>
  );
};

const InfoBody = ({ info, onChange }: { info: InfoElement; onChange: (info: InfoElement) => void }) => (
  <>
    <TextField
      label='Nimi (vain määrittelyssä)'
      value={info.title.fi}
      onChange={(value) => onChange({ ...info, title: { fi: value, sv: value, en: value } })}
    />
    <LangFields label='Teksti' multiline value={info.text} onChange={(value) => onChange({ ...info, text: value })} />
    <Check
      label='Korostettu'
      help='Korostettu ohjeteksti näytetään infolaatikkona.'
      checked={info.highlighted}
      onChange={(value) => onChange({ ...info, highlighted: value })}
    />
    <CommonRows element={info} onChange={(value) => onChange(value as InfoElement)} />
  </>
);

const LeafEditor = ({
  element,
  number,
  open,
  onToggle,
  onChange,
  actions,
}: {
  element: FieldElement | InfoElement;
  number: string;
  open: boolean;
  onToggle: () => void;
  onChange: (element: FieldElement | InfoElement) => void;
  actions: ReactNode;
}) => (
  <Card
    number={number}
    kind={element.kind === 'field' ? FIELD_TYPES[element.type].label : 'Ohjeteksti'}
    title={element.title.fi}
    open={open}
    onToggle={onToggle}
    actions={actions}
    variant={element.kind}
  >
    {element.kind === 'field' ? (
      <FieldBody field={element} onChange={onChange} />
    ) : (
      <InfoBody info={element} onChange={onChange} />
    )}
  </Card>
);

const ElementList = <T extends Element>({
  elements,
  numbers,
  onChange,
  allowGroups,
}: {
  elements: T[];
  numbers: Numbers;
  onChange: (elements: T[]) => void;
  allowGroups: boolean;
}) => {
  const { isOpen, toggle, show } = useOpen();
  const replace = (index: number, element: T) => onChange(elements.map((item, i) => (i === index ? element : item)));
  const add = (element: T) => {
    onChange([...elements, element]);
    show(element.id);
  };

  return (
    <div className='form-builder__elements'>
      {elements.map((element, index) => {
        const actions = (
          <ItemActions
            onUp={() => onChange(move(elements, index, -1))}
            onDown={() => onChange(move(elements, index, 1))}
            onCopy={() => {
              const copy = withNewIds(element);
              onChange([...elements.slice(0, index + 1), copy, ...elements.slice(index + 1)]);
            }}
            onRemove={() => onChange(elements.filter((_item, i) => i !== index))}
          />
        );
        if (element.kind === 'group') {
          return (
            <GroupEditor
              key={element.id}
              group={element}
              numbers={numbers}
              open={isOpen(element.id)}
              onToggle={() => toggle(element.id)}
              onChange={(value) => replace(index, value as T)}
              actions={actions}
            />
          );
        }
        return (
          <LeafEditor
            key={element.id}
            element={element}
            number={numbers[element.id]}
            open={isOpen(element.id)}
            onToggle={() => toggle(element.id)}
            onChange={(value) => replace(index, value as T)}
            actions={actions}
          />
        );
      })}
      <div className='form-builder__add-row'>
        <button type='button' className='button button--small form-builder__add' onClick={() => add(newField() as T)}>
          + Kenttä
        </button>
        <button type='button' className='button button--small form-builder__add' onClick={() => add(newInfo() as T)}>
          + Ohjeteksti
        </button>
        {allowGroups && (
          <button type='button' className='button button--small form-builder__add' onClick={() => add(newGroup() as T)}>
            + Ryhmä
          </button>
        )}
      </div>
    </div>
  );
};

const GroupEditor = ({
  group,
  numbers,
  open,
  onToggle,
  onChange,
  actions,
}: {
  group: GroupElement;
  numbers: Numbers;
  open: boolean;
  onToggle: () => void;
  onChange: (group: GroupElement) => void;
  actions: ReactNode;
}) => {
  const set = <K extends keyof GroupElement>(key: K, value: GroupElement[K]) => onChange({ ...group, [key]: value });
  return (
    <Card
      number={numbers[group.id]}
      kind={group.repeating ? 'Toistuva ryhmä' : 'Ryhmä'}
      title={group.title.fi}
      open={open}
      onToggle={onToggle}
      actions={actions}
      variant='group'
    >
      <LangFields label='Otsikko' value={group.title} onChange={(value) => set('title', value)} />
      <LangFields label='Ohje' multiline value={group.description} onChange={(value) => set('description', value)} />
      <div className='form-builder__row'>
        <Check
          label='Toistuva'
          help='Hakija voi lisätä ryhmän useamman kerran Lisää-napilla.'
          checked={group.repeating}
          onChange={(value) => set('repeating', value)}
        />
        <Check
          label='Rinnakkain'
          help='Ryhmän kentät näytetään vierekkäin.'
          checked={group.inline}
          onChange={(value) => set('inline', value)}
        />
      </div>
      {group.repeating && (
        <>
          <div className='form-builder__row'>
            <NumberField label='Vähintään' value={group.minItems} onChange={(value) => set('minItems', value)} />
            <NumberField label='Enintään' value={group.maxItems} onChange={(value) => set('maxItems', value)} />
          </div>
          <LangFields label='Lisää-napin teksti' value={group.addText} onChange={(value) => set('addText', value)} />
        </>
      )}
      <CommonRows element={group} onChange={(value) => onChange(value as GroupElement)} />
      <h4>Ryhmän kentät</h4>
      <ElementList
        elements={group.elements}
        numbers={numbers}
        allowGroups={false}
        onChange={(elements) => set('elements', elements)}
      />
    </Card>
  );
};

const StandardSectionBody = ({
  section,
  onChange,
}: {
  section: StandardSection;
  onChange: (section: StandardSection) => void;
}) => {
  const set = <K extends keyof StandardSection>(key: K, value: StandardSection[K]) =>
    onChange({ ...section, [key]: value });
  return (
    <>
      <Help>Vakio-osio on sama kaikilla lomakkeilla. Sen tekstejä ei tarvitse kirjoittaa.</Help>
      {section.standard === 'attachments_section' && (
        <CheckList
          label='Vakioliitteet'
          options={Object.entries(STANDARD_ATTACHMENTS).map(([value, label]) => ({ value, label }))}
          selected={section.attachments ?? []}
          onChange={(value) => set('attachments', value)}
        />
      )}
      <Check label='Ehdollinen' checked={section.conditional} onChange={(value) => set('conditional', value)} />
      <TextField
        label='Muutokset'
        multiline
        help='Vakio-osioon tarvittava muutos, esimerkiksi "Merkkiraja 1000".'
        value={section.changes}
        onChange={(value) => set('changes', value)}
      />
      <LangFields
        label='Ohje'
        multiline
        help='Lomakekohtainen ohje, joka näytetään vakiosisällön lisäksi.'
        value={section.description}
        onChange={(value) => set('description', value)}
      />
      <LangFields label='Tooltip' multiline value={section.tooltip} onChange={(value) => set('tooltip', value)} />
      <LangFields
        label='Korvaava teksti'
        multiline
        help='Vakio-osion uusi teksti, joka korvaa vakiotekstin kokonaan. Kerro Muutokset-kentässä, mikä muuttui.'
        value={section.replacement}
        onChange={(value) => set('replacement', value)}
      />
    </>
  );
};

export const PageEditor = ({
  page,
  numbers,
  onChange,
}: {
  page: Page;
  numbers: Numbers;
  onChange: (page: Page) => void;
}) => {
  const { isOpen, toggle, show } = useOpen();
  const [standardToAdd, setStandardToAdd] = useState('');
  const sections = page.sections;
  const setSections = (value: Section[]) => onChange({ ...page, sections: value });
  const isApplicantInfo = page.kind === 'standard' && page.standard === 'applicant_info';
  const availableStandard =
    page.kind === 'standard'
      ? Object.entries(STANDARD_SECTIONS).filter(
          ([key, info]) =>
            info.page === page.standard && !sections.some((s) => s.kind === 'standard' && s.standard === key),
        )
      : [];

  return (
    <div className='form-builder__page'>
      <h2>
        {numbers[page.id]}{' '}
        {page.kind === 'standard' ? STANDARD_PAGES[page.standard].label : page.title.fi || 'Uusi sivu'}
      </h2>
      {page.kind === 'standard' ? (
        <>
          <Help>{STANDARD_PAGES[page.standard].help}</Help>
          <TextField
            label='Muutokset'
            multiline
            help='Vakiosivuun tarvittava muutos.'
            value={page.changes}
            onChange={(value) => onChange({ ...page, changes: value })}
          />
          {!isApplicantInfo && (
            <LangFields
              label='Sivun ohje'
              multiline
              help='Lomakekohtainen ohje, joka näytetään sivun alussa.'
              value={page.description}
              onChange={(value) => onChange({ ...page, description: value })}
            />
          )}
        </>
      ) : (
        <>
          <LangFields
            label='Sivun otsikko'
            value={page.title}
            onChange={(value) => onChange({ ...page, title: value })}
          />
          <LangFields
            label='Sivun ohje'
            multiline
            value={page.description}
            onChange={(value) => onChange({ ...page, description: value })}
          />
          <Check
            label='Ehdollinen sivu'
            checked={page.conditional}
            onChange={(value) => onChange({ ...page, conditional: value })}
          />
        </>
      )}

      {!isApplicantInfo && (
        <>
          <h3>Osiot</h3>
          {sections.map((section, index) => {
            const actions = (
              <ItemActions
                onUp={() => setSections(move(sections, index, -1))}
                onDown={() => setSections(move(sections, index, 1))}
                onRemove={() => setSections(sections.filter((_item, i) => i !== index))}
              />
            );
            const replace = (value: Section) => setSections(sections.map((item, i) => (i === index ? value : item)));
            if (section.kind === 'standard') {
              return (
                <Card
                  key={section.id}
                  number={numbers[section.id]}
                  kind='Vakio-osio'
                  title={STANDARD_SECTIONS[section.standard]?.label ?? section.standard}
                  open={isOpen(section.id)}
                  onToggle={() => toggle(section.id)}
                  actions={actions}
                  variant='standard'
                >
                  <StandardSectionBody section={section} onChange={replace} />
                </Card>
              );
            }
            return (
              <Card
                key={section.id}
                number={numbers[section.id]}
                kind='Väliotsikko'
                title={section.title.fi}
                open={isOpen(section.id)}
                onToggle={() => toggle(section.id)}
                actions={actions}
                variant='section'
              >
                <LangFields
                  label='Otsikko'
                  value={section.title}
                  onChange={(value) => replace({ ...section, title: value })}
                />
                <LangFields
                  label='Ohje'
                  multiline
                  value={section.description}
                  onChange={(value) => replace({ ...section, description: value })}
                />
                <CommonRows element={section} onChange={(value) => replace(value as CustomSection)} />
                <h4>Osion elementit</h4>
                <ElementList
                  elements={section.elements}
                  numbers={numbers}
                  allowGroups
                  onChange={(elements) => replace({ ...section, elements })}
                />
              </Card>
            );
          })}
          <div className='form-builder__add-row'>
            <button
              type='button'
              className='button button--small form-builder__add'
              onClick={() => {
                const section = newCustomSection();
                setSections([...sections, section]);
                show(section.id);
              }}
            >
              + Väliotsikko
            </button>
            {availableStandard.length > 0 && (
              <span className='form-builder__add-standard'>
                <select
                  aria-label='Lisättävä vakio-osio'
                  value={standardToAdd}
                  onChange={(event) => setStandardToAdd(event.target.value)}
                >
                  <option value=''>– Valitse vakio-osio –</option>
                  {availableStandard.map(([key, info]) => (
                    <option key={key} value={key}>
                      {info.label}
                    </option>
                  ))}
                </select>
                <button
                  type='button'
                  className='button button--small form-builder__add'
                  disabled={!standardToAdd}
                  onClick={() => {
                    setSections([...sections, newStandardSection(standardToAdd)]);
                    setStandardToAdd('');
                  }}
                >
                  + Vakio-osio
                </button>
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
};

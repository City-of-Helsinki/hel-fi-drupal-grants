import { createContext, type ReactNode, useContext, useId } from 'react';
import type { Lang, LangText } from '../types';

const LANGS: Lang[] = ['fi', 'sv', 'en'];

/** True when the specification is locked and shown read-only. */
export const ReadOnlyContext = createContext(false);

export const Help = ({ children }: { children: ReactNode }) => <p className='form-builder__help'>{children}</p>;

export const TextField = ({
  label,
  value,
  onChange,
  help,
  multiline = false,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  help?: string;
  multiline?: boolean;
  type?: string;
}) => {
  const id = useId();
  const readOnly = useContext(ReadOnlyContext);
  return (
    <div className='form-builder__field'>
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea
          id={id}
          rows={3}
          value={value}
          disabled={readOnly}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          id={id}
          type={type}
          value={value}
          disabled={readOnly}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {help && <Help>{help}</Help>}
    </div>
  );
};

export const NumberField = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
}) => {
  const id = useId();
  const readOnly = useContext(ReadOnlyContext);
  return (
    <div className='form-builder__field form-builder__field--small'>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type='number'
        value={value ?? ''}
        disabled={readOnly}
        onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))}
      />
    </div>
  );
};

export const LangFields = ({
  label,
  value,
  onChange,
  multiline = false,
  help,
}: {
  label: string;
  value: LangText;
  onChange: (value: LangText) => void;
  multiline?: boolean;
  help?: string;
}) => {
  const id = useId();
  const readOnly = useContext(ReadOnlyContext);
  return (
    <fieldset className='form-builder__langs'>
      <legend>{label}</legend>
      {help && <Help>{help}</Help>}
      {LANGS.map((lang) => (
        <div key={lang} className='form-builder__lang'>
          <label htmlFor={`${id}-${lang}`}>{lang}</label>
          {multiline ? (
            <textarea
              id={`${id}-${lang}`}
              rows={3}
              value={value[lang]}
              disabled={readOnly}
              onChange={(event) => onChange({ ...value, [lang]: event.target.value })}
            />
          ) : (
            <input
              id={`${id}-${lang}`}
              type='text'
              value={value[lang]}
              disabled={readOnly}
              onChange={(event) => onChange({ ...value, [lang]: event.target.value })}
            />
          )}
        </div>
      ))}
    </fieldset>
  );
};

export const Check = ({
  label,
  checked,
  onChange,
  help,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  help?: string;
}) => {
  const id = useId();
  const readOnly = useContext(ReadOnlyContext);
  return (
    <div className='form-builder__check'>
      <input
        id={id}
        type='checkbox'
        checked={checked}
        disabled={readOnly}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label htmlFor={id}>{label}</label>
      {help && <Help>{help}</Help>}
    </div>
  );
};

export const YesNo = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean | null;
  onChange: (value: boolean | null) => void;
}) => {
  const id = useId();
  const readOnly = useContext(ReadOnlyContext);
  return (
    <fieldset className='form-builder__yesno'>
      <legend>{label}</legend>
      {[
        ['Kyllä', true],
        ['Ei', false],
      ].map(([text, option]) => (
        <span key={String(option)}>
          <input
            id={`${id}-${option}`}
            type='radio'
            name={id}
            checked={value === option}
            disabled={readOnly}
            onChange={() => onChange(option as boolean)}
          />
          <label htmlFor={`${id}-${option}`}>{text as string}</label>
        </span>
      ))}
    </fieldset>
  );
};

export const Choice = <T extends string>({
  label,
  value,
  options,
  onChange,
  help,
}: {
  label: string;
  value: T | '';
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  help?: string;
}) => {
  const id = useId();
  const readOnly = useContext(ReadOnlyContext);
  return (
    <div className='form-builder__field'>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} disabled={readOnly} onChange={(event) => onChange(event.target.value as T)}>
        <option value=''>– Valitse –</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {help && <Help>{help}</Help>}
    </div>
  );
};

export const CheckList = ({
  label,
  options,
  selected,
  onChange,
  columns = false,
  help,
}: {
  label: string;
  options: Array<{ value: string; label: string; tag?: string }>;
  selected: string[];
  onChange: (value: string[]) => void;
  columns?: boolean;
  help?: string;
}) => {
  const id = useId();
  const readOnly = useContext(ReadOnlyContext);
  return (
    <fieldset className={`form-builder__checklist${columns ? ' form-builder__checklist--columns' : ''}`}>
      <legend>{label}</legend>
      {help && <Help>{help}</Help>}
      <div>
        {options.map((option) => (
          <div key={option.value} className='form-builder__check'>
            <input
              id={`${id}-${option.value}`}
              type='checkbox'
              checked={selected.includes(option.value)}
              disabled={readOnly}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...selected, option.value]
                    : selected.filter((value) => value !== option.value),
                )
              }
            />
            <label htmlFor={`${id}-${option.value}`}>
              {option.label}
              {option.tag && <span className='form-builder__tag'> {option.tag}</span>}
            </label>
          </div>
        ))}
      </div>
    </fieldset>
  );
};

import { useState } from 'react';
import { newCustomPage, newStandardPage, newStandardSection, STANDARD_PAGES } from '../constants';
import { getNumbers } from '../generate';
import type { Page, Specification } from '../types';
import { ReadOnlyContext } from './Inputs';
import { PageEditor } from './PageEditor';

const pageLabel = (page: Page) =>
  page.kind === 'standard' ? STANDARD_PAGES[page.standard].label : page.title.fi || 'Uusi sivu';

export const Editor = ({
  initial,
  readOnly,
  onChange,
}: {
  initial: Specification;
  readOnly: boolean;
  onChange: (spec: Specification) => void;
}) => {
  const [spec, setSpec] = useState<Specification>(initial);
  const [selected, setSelected] = useState<string>(
    initial.pages.find((page) => page.kind === 'custom')?.id ?? initial.pages[0]?.id ?? '',
  );

  const numbers = getNumbers(spec);
  const update = (next: Specification) => {
    if (readOnly) return;
    setSpec(next);
    onChange(next);
  };
  const updatePage = (index: number, page: Page) =>
    update({ ...spec, pages: spec.pages.map((item, i) => (i === index ? page : item)) });

  const selectedIndex = spec.pages.findIndex((page) => page.id === selected);
  const selectedPage = selectedIndex >= 0 ? spec.pages[selectedIndex] : null;

  const addPage = () => {
    const page = newCustomPage();
    // New pages go before the budget and attachments pages.
    const insertAt = spec.pages.findIndex(
      (item) => item.kind === 'standard' && (item.standard === 'budget' || item.standard === 'attachments'),
    );
    const pages = [...spec.pages];
    pages.splice(insertAt >= 0 ? insertAt : pages.length, 0, page);
    update({ ...spec, pages });
    setSelected(page.id);
  };

  const hasBudget = spec.pages.some((page) => page.kind === 'standard' && page.standard === 'budget');

  const movePage = (index: number, delta: number) => {
    const target = index + delta;
    const pages = [...spec.pages];
    if (target < 0 || target >= pages.length) return;
    // Applicant info stays first.
    if (target === 0) return;
    [pages[index], pages[target]] = [pages[target], pages[index]];
    update({ ...spec, pages });
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only stops Enter from submitting the Drupal form.
    <div
      className={`form-builder__editor${readOnly ? ' form-builder--readonly' : ''}`}
      onKeyDown={(event) => {
        // The builder is inside the Drupal form: Enter in a text input would
        // submit it.
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
      }}
    >
      <ReadOnlyContext.Provider value={readOnly}>
        <div className='form-builder__layout'>
          <nav className='form-builder__nav' aria-label='Lomakkeen sivut'>
            {spec.pages.map((page, index) => (
              <div key={page.id} className='form-builder__nav-item'>
                <button
                  type='button'
                  className={selected === page.id ? 'is-active' : ''}
                  aria-current={selected === page.id ? 'page' : undefined}
                  onClick={() => setSelected(page.id)}
                >
                  {numbers[page.id]}. {pageLabel(page)}
                </button>
                {(page.kind === 'custom' || page.standard === 'budget') && (
                  <span className='form-builder__nav-actions'>
                    {page.kind === 'custom' && (
                      <>
                        <button type='button' aria-label='Siirrä sivu ylös' onClick={() => movePage(index, -1)}>
                          ↑
                        </button>
                        <button type='button' aria-label='Siirrä sivu alas' onClick={() => movePage(index, 1)}>
                          ↓
                        </button>
                      </>
                    )}
                    <button
                      type='button'
                      aria-label='Poista sivu'
                      onClick={() => {
                        if (window.confirm(`Poistetaanko sivu "${pageLabel(page)}"?`)) {
                          update({ ...spec, pages: spec.pages.filter((item) => item.id !== page.id) });
                          setSelected(spec.pages[0]?.id ?? '');
                        }
                      }}
                    >
                      ✕
                    </button>
                  </span>
                )}
              </div>
            ))}
            <span className='form-builder__nav-fixed'>{spec.pages.length + 1}. Vahvista, esikatsele ja lähetä</span>
            <button type='button' className='button button--small form-builder__add' onClick={addPage}>
              + Uusi sivu
            </button>
            {!hasBudget && (
              <button
                type='button'
                className='button button--small form-builder__add'
                onClick={() => {
                  const page = newStandardPage(
                    'budget',
                    ['income_section', 'expenditure_section'].map(newStandardSection),
                  );
                  const pages = [...spec.pages];
                  const at = pages.findIndex((item) => item.kind === 'standard' && item.standard === 'attachments');
                  pages.splice(at >= 0 ? at : pages.length, 0, page);
                  update({ ...spec, pages });
                }}
              >
                + Talousarvio-sivu
              </button>
            )}
          </nav>

          <div className='form-builder__main'>
            {selectedPage ? (
              <PageEditor
                key={selectedPage.id}
                page={selectedPage}
                numbers={numbers}
                onChange={(page) => updatePage(selectedIndex, page)}
              />
            ) : (
              <p>Valitse sivu vasemmalta.</p>
            )}
          </div>
        </div>
      </ReadOnlyContext.Provider>
    </div>
  );
};

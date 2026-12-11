import type { Generated } from './generate';
import type { Reference, Specification } from './types';

/** What the builder stores in the specification's data field. */
export type StoredData = { specification: Pick<Specification, 'version' | 'pages'>; generated?: Generated };

export const fetchReference = async (): Promise<Reference> => {
  const response = await fetch(drupalSettings.grants_form_builder.reference, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  return response.json();
};

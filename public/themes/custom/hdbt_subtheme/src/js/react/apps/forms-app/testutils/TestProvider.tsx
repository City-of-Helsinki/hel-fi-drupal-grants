import { Provider, type WritableAtom } from 'jotai';
import { useHydrateAtoms } from 'jotai/utils';
import type { JSX } from 'react';

// Pairs of [atom, initial value]. Hydration only sets the value, so the atom's
// own write arguments are irrelevant and any writable atom is accepted.
type HydratableAtom = WritableAtom<unknown, [never], unknown>;
type InitialValues = Iterable<readonly [HydratableAtom, unknown]>;

type propType = { initialValues: InitialValues; children: JSX.Element };

const HydrateAtoms = ({ initialValues, children }: propType) => {
  useHydrateAtoms(new Map(initialValues) as Map<WritableAtom<unknown, unknown[], unknown>, unknown>);
  return children;
};

export const TestProvider = ({ initialValues, children }: propType) => (
  <Provider>
    <HydrateAtoms initialValues={initialValues}>{children}</HydrateAtoms>
  </Provider>
);

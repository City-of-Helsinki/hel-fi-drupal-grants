import type { RJSFSchema } from '@rjsf/utils';

/**
 * Markers that FormWrapper's transformData adds to the form schema.
 *
 * `_step` is set on each step (root property) to the step id, and
 * `_isSection` on each object property of a step definition.
 */
export type FormSchemaMarkers = { _isSection?: boolean; _step?: string };

export type FormSchema = RJSFSchema & FormSchemaMarkers;

import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import { useTranslation } from 'react-i18next';

/**
 * Schema node handled by the translation walker.
 *
 * Only the keys the walker reads are listed. Nested nodes may also be plain
 * strings, which are translated as is.
 */
type SchemaElement = {
  additionalItems?: SchemaNode;
  allOf?: SchemaNode[];
  default?: unknown;
  definitions?: Record<string, SchemaNode>;
  description?: string;
  enum?: unknown[];
  if?: SchemaNode;
  items?: SchemaNode | SchemaNode[];
  options?: Array<{ label: string; [key: string]: unknown }>;
  properties?: Record<string, SchemaNode>;
  then?: SchemaNode;
  title?: string;
  [key: string]: unknown;
};

type SchemaNode = SchemaElement | string;

/**
 * Check if value should be translated.
 *
 * @param {unknown} value - value to check
 * @return {boolean} - result
 */
const isTranslatableString = (value: unknown): value is string => typeof value === 'string' && value.includes('.');

/**
 * Translates given data using the provided schema and uiSchema.
 * The translated data is then returned in an object with the same structure as the input data.
 * The schema and uiSchema are recursively translated, and the translated values are replaced in the same structure.
 *
 * @param {object} data - An object that contains the schema and uiSchema to be translated.
 * @return {object} An object with the same structure as the input data, but with the translated values.
 */
export const useTranslateData = <T extends { schema: RJSFSchema; ui_schema: UiSchema }>(data: T) => {
  const { t } = useTranslation();
  const { schema, ui_schema } = data;

  const translateSchemaElement = (element: SchemaElement): SchemaElement => {
    const result: SchemaElement = { ...element };
    (['description', 'title', 'default'] as const).forEach((key) => {
      const value = element[key];
      if (value && isTranslatableString(value)) {
        result[key] = t(value);
      }
    });

    return result;
  };

  const iterateSchema = (element: SchemaNode): SchemaNode => {
    if (typeof element === 'string') {
      return t(element);
    }

    const translations = translateSchemaElement(element);
    const result: SchemaElement = { ...element, ...translations };

    (['properties', 'definitions'] as const).forEach((key) => {
      const children = element?.[key];
      if (children) {
        const keyResult: Record<string, SchemaNode> = {};
        Object.entries(children).forEach(([subKey, value]) => {
          keyResult[subKey] = iterateSchema(value);
        });
        result[key] = keyResult;
      }
    });

    (['if', 'then', 'additionalItems'] as const).forEach((key) => {
      const child = element?.[key];
      if (child) {
        result[key] = iterateSchema(child);
      }
    });

    if (element?.items && Array.isArray(element.items)) {
      result.items = element.items.map((item) => iterateSchema(item));
    }

    if (element?.enum && Array.isArray(element.enum)) {
      result.enum = element.enum.map((item) => (isTranslatableString(item) ? t(item) : item));
    }

    if (element?.options && Array.isArray(element.options)) {
      result.options = element.options.map(({ label, ...rest }) => ({
        ...rest,
        label: t(label),
      }));
    }

    if (element.allOf && Array.isArray(element.allOf)) {
      result.allOf = element.allOf.map((item) => iterateSchema(item));
    }

    return result;
  };

  const translateUiSchemaElement = (element: string, key: string) => {
    const translatableKeys = [
      'addText',
      'checkboxLabel',
      'printableName',
      'removeText',
      'tooltipButtonLabel',
      'tooltipLabel',
      'tooltipText',
      'ui:help',
    ];

    if (translatableKeys.includes(key)) {
      return t(element);
    }

    const tranlatableArrays = ['ui:enumNames'];

    if (tranlatableArrays.includes(key) && Array.isArray(element)) {
      return element.map((item: string) => (isTranslatableString(item) ? t(item) : item));
    }

    return element;
  };

  const iterateUiSchema = (uiSchema: UiSchema) => {
    const result: UiSchema = {};

    if (!uiSchema) {
      return result;
    }

    Object.entries(uiSchema).forEach(([key, value]) => {
      if (typeof value === 'object' && !Array.isArray(value) && value !== null) {
        result[key] = iterateUiSchema(value);
      } else {
        result[key] = translateUiSchemaElement(value, key);
      }
    });

    return result;
  };

  return {
    ...data,
    schema: iterateSchema(schema as SchemaElement) as RJSFSchema,
    ui_schema: iterateUiSchema(ui_schema),
  };
};

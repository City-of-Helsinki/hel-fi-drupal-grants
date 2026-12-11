declare namespace drupalSettings {
  /** Settings of the builder in the form specification edit form. */
  const grants_form_builder: {
    /** URL of the reference data endpoint. */
    reference: string;
    /** True when the specification is shown read-only. */
    read_only: boolean;
  };

  /** Settings of the preview page of a saved form specification. */
  const grants_form_builder_preview: {
    name: { fi: string; sv: string | null; en: string | null };
    schema: any;
    uiSchema: any;
    translations: Record<string, Record<string, string>>;
    applicant_types: string[];
  };
}

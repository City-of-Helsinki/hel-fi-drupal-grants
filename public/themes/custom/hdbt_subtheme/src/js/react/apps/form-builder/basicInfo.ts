import { newSpecification } from './constants';
import type { BasicInfo } from './types';

/**
 * Reads the basic information from the Drupal form around the builder.
 *
 * The basic information is edited with regular Drupal fields, but the
 * generated fixtures (settings.json, form title) need it too. Elements are
 * read directly instead of with FormData, so read-only (disabled) forms work.
 */
export const readBasicInfo = (form: HTMLFormElement | null): BasicInfo => {
  const basic = newSpecification().basic;
  if (!form) return basic;

  const value = (name: string) =>
    (
      form.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[name="${name}"]`)?.value ?? ''
    ).trim();
  const text = (field: string) => value(`${field}[0][value]`);
  const checked = (name: string) => Boolean(form.querySelector<HTMLInputElement>(`[name="${name}"]`)?.checked);
  const checkedValues = (field: string) =>
    Array.from(form.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][name^="${field}["]:checked`)).map(
      (input) => input.value,
    );
  const select = (name: string) => {
    const selected = value(name);
    return selected === '_none' ? '' : selected;
  };

  return {
    ...basic,
    formId: text('application_type_id'),
    name: { fi: text('label'), sv: text('name_sv'), en: text('name_en') },
    ordererName: text('orderer_name'),
    ordererEmail: text('orderer_email'),
    description: text('description'),
    industry: select('application_industry'),
    targetGroup: Number(select('application_target_group')) || null,
    applicantTypes: checkedValues('applicant_types'),
    actingYears: text('acting_years'),
    applicationPeriod: text('application_period'),
    continuous: checked('application_continuous[value]'),
    disableCopy: checked('disable_copying[value]'),
    avus2Base: text('avus2_base'),
    tprServiceChannel: text('tpr_service_channel'),
    errandService: text('errand_service'),
    subventionTypes: checkedValues('application_subvention_type'),
    subventionNotes: text('subvention_notes'),
    avus2Only: text('avus2_only'),
    conditions: text('conditions'),
  };
};

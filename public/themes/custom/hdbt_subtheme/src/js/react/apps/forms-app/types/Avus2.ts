/**
 * Message between the applicant and the Avus2 case handling system.
 *
 * Stored in the ATV document's `messages` array.
 */
export type Avus2Message = {
  body: string;
  caseId: string;
  messageId: string;
  messageStatus?: string;
  sendDateTime: string;
  sentBy: string;
  [key: string]: unknown;
};

/**
 * "Save my contacts" on the notice (REQ-MOV-016): the trusted contacts of the old
 * copy, in the exact format of the app's own export (exportContactsAsJson), which
 * the new app imports through Manage Contacts → Import. Pure: takes the raw
 * localStorage value.
 */
export const CONTACTS_STORAGE_KEY = "qrshare_trusted_contacts";
export const CONTACTS_FILE_NAME = "qrshare-contacts.json";

/** The file content, or null when there is nothing to save (missing, empty or corrupt). */
export function contactsExportJson(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let contacts: unknown;
  try {
    contacts = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(contacts) || contacts.length === 0) return null;
  return JSON.stringify({ version: 1, qrshare_contacts: contacts }, null, 2);
}

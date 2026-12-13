import { describe, expect, it } from "bun:test";
import { CONTACTS_FILE_NAME, contactsExportJson } from "../../src/redirect/export";

// localStorage["qrshare_trusted_contacts"] as the app stores it.
const STORED =
  '[{"name":"Alice é","fingerprint":"ab12cd34","publicKeyJwk":{"kty":"EC","crv":"P-256","x":"x1","y":"y1"},"ecdhPublicKeyJwk":{"kty":"EC","crv":"P-256","x":"x2","y":"y2"},"addedAt":1760000000000}]';
// exportContactsAsJson() of src/crypto/contacts.ts at c231a20, run on STORED.
const APP_EXPORT =
  '{\n  "version": 1,\n  "qrshare_contacts": [\n    {\n      "name": "Alice é",\n      "fingerprint": "ab12cd34",\n      "publicKeyJwk": {\n        "kty": "EC",\n        "crv": "P-256",\n        "x": "x1",\n        "y": "y1"\n      },\n      "ecdhPublicKeyJwk": {\n        "kty": "EC",\n        "crv": "P-256",\n        "x": "x2",\n        "y": "y2"\n      },\n      "addedAt": 1760000000000\n    }\n  ]\n}';

describe("contactsExportJson (REQ-MOV-016)", () => {
  it("gives the same bytes as the app's contacts export", () => {
    expect(CONTACTS_FILE_NAME).toBe("qrshare-contacts.json");
    expect(contactsExportJson(STORED)).toBe(APP_EXPORT);
  });

  it("is readable by the app's importer (qrshare_contacts array with fingerprint and key)", () => {
    const data = JSON.parse(contactsExportJson(STORED)!);
    expect(Array.isArray(data.qrshare_contacts)).toBe(true);
    expect(data.qrshare_contacts[0].fingerprint).toBe("ab12cd34");
    expect(data.qrshare_contacts[0].publicKeyJwk).toBeDefined();
  });

  it("offers nothing for missing, empty or corrupt storage", () => {
    for (const raw of [null, undefined, "", "[]", "{", "null", '{"a":1}', '"text"', "42"]) {
      expect(contactsExportJson(raw)).toBeNull();
    }
  });
});

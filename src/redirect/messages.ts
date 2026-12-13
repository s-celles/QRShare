/**
 * Texts of the notice shown in an installed copy (REQ-MOV-011..016), in the three
 * languages of the app, with its wording (Trusted Contacts, Manage Contacts, Import).
 * Plain text only: the notice is rendered with textContent.
 */
export type NoticeLocale = "en" | "fr" | "ar";

export interface NoticeMessages {
  title: string;
  moved: string;
  noUpdates: string;
  open: string;
  reinstall: string;
  dataStays: string;
  identity: string;
  clearDataWarning: string;
  saveContacts: string;
  importHint: string;
}

export const MESSAGES: Record<NoticeLocale, NoticeMessages> = {
  en: {
    title: "QRShare has moved",
    moved: "QRShare now lives at https://qrsharix.github.io/",
    noUpdates: "This installed copy comes from the former address. It no longer works and no longer receives updates.",
    open: "Open QRShare at the new address",
    reinstall: "Install QRShare from the new address, then uninstall this copy.",
    dataStays:
      "The data of this copy stays on this device, under the former address, and is not moved: settings, trusted contacts, the device identity (signing and encryption keys), the device name and saved collaborative documents.",
    identity:
      "The device identity cannot be moved: the new app creates a new one, so your contacts will have to add you again.",
    clearDataWarning:
      "When you uninstall this copy, do not choose “clear data”: it would erase all the data of s-celles.github.io, including that of Progressive Web Office and CAScad.",
    saveContacts: "Save my contacts",
    importHint: "Then, in the new app, open Manage Contacts and choose Import to add them back.",
  },
  fr: {
    title: "QRShare a déménagé",
    moved: "QRShare se trouve désormais à l’adresse https://qrsharix.github.io/",
    noUpdates:
      "Cette copie installée provient de l’ancienne adresse. Elle ne fonctionne plus et ne reçoit plus de mises à jour.",
    open: "Ouvrir QRShare à la nouvelle adresse",
    reinstall: "Installez QRShare depuis la nouvelle adresse, puis désinstallez cette copie.",
    dataStays:
      "Les données de cette copie restent sur cet appareil, sous l’ancienne adresse, et ne sont pas déplacées : paramètres, contacts de confiance, identité de l’appareil (clés de signature et de chiffrement), nom de l’appareil et documents collaboratifs enregistrés.",
    identity:
      "L’identité de l’appareil ne peut pas être déplacée : la nouvelle application en crée une nouvelle, vos contacts devront donc vous ajouter à nouveau.",
    clearDataWarning:
      "En désinstallant cette copie, ne choisissez pas « effacer les données » : cela effacerait toutes les données de s-celles.github.io, y compris celles de Progressive Web Office et de CAScad.",
    saveContacts: "Enregistrer mes contacts",
    importHint:
      "Ensuite, dans la nouvelle application, ouvrez « Gérer les contacts » et choisissez « Importer » pour les ajouter.",
  },
  // The address is wrapped in a left-to-right isolate (U+2066 … U+2069), so that the
  // trailing slash stays at its end in right-to-left text.
  ar: {
    title: "انتقل QRShare إلى عنوان جديد",
    moved: "QRShare متاح الآن على العنوان: \u2066https://qrsharix.github.io/\u2069",
    noUpdates:
      "هذه النسخة المثبتة تأتي من العنوان السابق. لم تعد تعمل ولن تتلقى تحديثات.",
    open: "افتح QRShare على العنوان الجديد",
    reinstall: "ثبّت QRShare من العنوان الجديد، ثم ألغِ تثبيت هذه النسخة.",
    dataStays:
      "تبقى بيانات هذه النسخة على هذا الجهاز تحت العنوان السابق ولا تُنقل: الإعدادات، وجهات الاتصال الموثوقة، وهوية الجهاز (مفاتيح التوقيع والتشفير)، واسم الجهاز، والمستندات التعاونية المحفوظة.",
    identity:
      "لا يمكن نقل هوية الجهاز: سينشئ التطبيق الجديد هوية جديدة، لذا يجب على جهات اتصالك إضافتك من جديد.",
    clearDataWarning:
      "عند إلغاء تثبيت هذه النسخة، لا تختر «مسح البيانات»: سيؤدي ذلك إلى مسح جميع بيانات s-celles.github.io، بما في ذلك بيانات Progressive Web Office و CAScad.",
    saveContacts: "حفظ جهات اتصالي",
    importHint:
      "بعد ذلك، في التطبيق الجديد، افتح «إدارة جهات الاتصال» واختر «استيراد» لإضافتها.",
  },
};

const SUPPORTED: ReadonlySet<string> = new Set(["en", "fr", "ar"]);

/**
 * The language stored by the old app (`qrshare-locale`) when it is en, fr or ar;
 * otherwise ("auto", missing, other) the first browser language whose primary
 * subtag is supported; otherwise English.
 */
export function pickLocale(stored: string | null | undefined, languages: readonly string[] | undefined): NoticeLocale {
  if (stored && SUPPORTED.has(stored)) return stored as NoticeLocale;
  for (const tag of languages ?? []) {
    const primary = tag.split("-")[0].toLowerCase();
    if (SUPPORTED.has(primary)) return primary as NoticeLocale;
  }
  return "en";
}

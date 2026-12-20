// Lightweight localization helper. Strings live here; components call t(key).
export type Locale = "en";

const STRINGS: Record<Locale, Record<string, string>> = {
  en: {
    "videoEditor.title": "AI editing workspace",
    "videoEditor.importEdl": "Import EDL",
    "videoEditor.media": "Project media",
  },
};

let currentLocale: Locale = "en";

export function setLocale(locale: Locale) {
  currentLocale = locale;
}

export function t(key: string): string {
  return STRINGS[currentLocale]?.[key] ?? key;
}

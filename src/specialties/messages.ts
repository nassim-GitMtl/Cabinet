import type { Locale } from "@/i18n/config";
import dentalAr from "./dental/messages/ar.json";
import dentalEn from "./dental/messages/en.json";
import dentalFr from "./dental/messages/fr.json";

/** Translations each specialty module owns (`src/specialties/<module>/messages`), by locale. */
export const SPECIALTY_MESSAGES = {
  dentistry: { fr: dentalFr, en: dentalEn, ar: dentalAr },
} as const;

/** Module translations under `specialtyModules.<key>`, merged with the core messages when a request loads them. */
export function specialtyMessages(locale: Locale) {
  return {
    specialtyModules: Object.fromEntries(Object.entries(SPECIALTY_MESSAGES).map(([key, byLocale]) => [key, byLocale[locale]])),
  };
}

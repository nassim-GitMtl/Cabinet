import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, type Locale } from "./config";
import { specialtyMessages } from "@/specialties/messages";

async function resolveLocale(): Promise<Locale> {
  const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(fromCookie)) return fromCookie;
  const accept = (await headers()).get("accept-language") ?? "";
  const preferred = accept.split(",").map((p) => p.split(";")[0]?.trim().slice(0, 2));
  return preferred.find(isLocale) ?? DEFAULT_LOCALE;
}

export default getRequestConfig(async () => {
  const locale = await resolveLocale();
  return {
    locale,
    // Core messages plus the translations each specialty module owns (namespace `specialtyModules.<key>`).
    messages: { ...(await import(`../../messages/${locale}.json`)).default, ...specialtyMessages(locale) },
    timeZone: "Africa/Algiers",
  };
});

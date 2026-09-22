import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";

import { defaultLocale, isLocale, localeCookieName } from "./config";

async function resolveLocale() {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get(localeCookieName)?.value;
  if (cookieLocale && isLocale(cookieLocale)) {
    return cookieLocale;
  }

  const acceptLanguage = (await headers()).get("accept-language");
  const preferred = acceptLanguage?.split(",")[0]?.split("-")[0];
  if (preferred && isLocale(preferred)) {
    return preferred;
  }

  return defaultLocale;
}

interface MessagesModule {
  default: Record<string, unknown>;
}

export default getRequestConfig(async () => {
  const locale = await resolveLocale();
  const messagesModule = (await import(`../../messages/${locale}.json`)) as MessagesModule;

  return {
    locale,
    messages: messagesModule.default,
  };
});

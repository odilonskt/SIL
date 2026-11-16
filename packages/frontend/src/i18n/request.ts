import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";

import { isLocale, localeCookieName } from "./config";
import { LOCALE_HEADER, preferredLocale } from "./paths";

async function resolveLocale() {
  const requestHeaders = await headers();
  // URL por idioma (/en/precos): o proxy decide e sobrescreve este header; ele manda sobre cookie e Accept-Language.
  const fromUrl = requestHeaders.get(LOCALE_HEADER);
  if (fromUrl && isLocale(fromUrl)) {
    return fromUrl;
  }

  const cookieStore = await cookies();
  return preferredLocale(
    cookieStore.get(localeCookieName)?.value,
    requestHeaders.get("accept-language")
  );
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

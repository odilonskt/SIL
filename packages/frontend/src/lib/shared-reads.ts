import { zapiApi } from "@/components/zapi/zapi-api";
import { getSalesPosts, getUserStats, listMarketplaceTags, listSocialConnections } from "@/lib/api";

/** Blocos que montam juntos dividem a mesma chamada em voo; terminou, a próxima leitura busca de novo. */
export function once<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    if (!pending) {
      pending = load();
      const clear = () => {
        pending = null;
      };
      pending.then(clear, clear);
    }
    return pending;
  };
}

export const readStats = once(() => getUserStats());
export const readMarketplaceTags = once(() => listMarketplaceTags());
export const readSocialConnections = once(() => listSocialConnections());
export const readSalesPosts = once(() => getSalesPosts());
export const readZapiConnections = once(() => zapiApi.listConnections());

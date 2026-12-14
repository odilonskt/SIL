// Entrada do Worker `sil`: acrescenta os headers de IP/segredo (src/lib/sil-proxy-headers.ts) e entrega ao Worker do OpenNext.
// `.open-next/worker.js` só existe depois do build; por isso este arquivo é JS (o tsc não o resolve).
import openNextWorker from "./.open-next/worker.js";
import { toApiRequest, withSilProxyHeaders } from "./src/lib/sil-proxy-headers.ts";

export { BucketCachePurge, DOQueueHandler, DOShardedTagCache } from "./.open-next/worker.js";

export default {
  fetch(request, env, ctx) {
    const proxied = withSilProxyHeaders(request, env.SIL_PROXY_SECRET);
    const api = toApiRequest(proxied, env.API_ORIGIN);
    // redirect "manual": o 302 (login Google) e o Set-Cookie chegam intactos ao navegador.
    return api ? fetch(api, { redirect: "manual" }) : openNextWorker.fetch(proxied, env, ctx);
  },
};

// Entrada do Worker `sil`: acrescenta os headers de IP/segredo (src/lib/sil-proxy-headers.ts) e entrega ao Worker do OpenNext.
// `.open-next/worker.js` só existe depois do build; por isso este arquivo é JS (o tsc não o resolve).
import openNextWorker from "./.open-next/worker.js";
import { withSilProxyHeaders } from "./src/lib/sil-proxy-headers.ts";

export { BucketCachePurge, DOQueueHandler, DOShardedTagCache } from "./.open-next/worker.js";

export default {
  fetch(request, env, ctx) {
    return openNextWorker.fetch(withSilProxyHeaders(request, env.SIL_PROXY_SECRET), env, ctx);
  },
};

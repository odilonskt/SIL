import type { ServerResponse } from 'http';

// Avatares enviados via /auth/profile/avatar. `nosniff` impede o navegador de reinterpretar o conteúdo
// (o Content-Type vem da extensão). Cross-Origin-Resource-Policy liberado só aqui (não globalmente) porque o
// frontend roda em outra origem e exibe essas imagens via <img>; este setHeaders roda depois do helmet e
// sobrescreve o `same-origin` dele só para estes arquivos.
export const uploadsStaticOptions = {
  prefix: '/uploads/',
  setHeaders: (res: Pick<ServerResponse, 'setHeader'>) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  },
};

/**
 * Ambientes locais: só neles a API afrouxa algo (Swagger, cookie sem `secure`, chave de log opcional). Todo o resto
 * (`production`, `staging` e qualquer valor inesperado) é tratado como exposto à internet: falha fechado (#811).
 */
export const LOCAL_NODE_ENVS: readonly string[] = ['development', 'test'];

export const isLocalEnv = (nodeEnv: string | undefined): boolean =>
  nodeEnv !== undefined && LOCAL_NODE_ENVS.includes(nodeEnv);

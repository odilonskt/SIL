import axios from "axios";

/** Status em que o texto do servidor é escrito por nós para o usuário; nos demais vale o fallback. */
const SERVER_MESSAGE_STATUSES = [400, 403, 409, 422, 429, 501];
const MAX_SERVER_MESSAGE_LENGTH = 200;

/** Status HTTP de um erro do axios, ou `undefined` (rede, timeout, outro tipo de erro). */
export function getApiErrorStatus(error: unknown): number | undefined {
  return axios.isAxiosError(error) ? error.response?.status : undefined;
}

/**
 * Extrai uma mensagem de erro segura de uma resposta de API pra exibir ao
 * usuário: o texto do servidor só passa em 400/403/409/422/429/501 (501 é
 * sempre escrito por nós: recurso que a loja não oferece), não vazio e até
 * 200 caracteres; nos demais vale o `fallback`, para não vazar detalhes
 * internos (outros 5xx, rede, exceções).
 */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  const status = getApiErrorStatus(error);
  if (status === undefined || !SERVER_MESSAGE_STATUSES.includes(status)) {
    return fallback;
  }
  const data: unknown = axios.isAxiosError<{ message?: unknown }>(error)
    ? error.response?.data?.message
    : undefined;
  const message: unknown = Array.isArray(data) ? (data as unknown[])[0] : data;
  if (
    typeof message === "string" &&
    message.length > 0 &&
    message.length <= MAX_SERVER_MESSAGE_LENGTH
  ) {
    return message;
  }
  return fallback;
}

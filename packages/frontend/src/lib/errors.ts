import axios from "axios";

/**
 * Extrai uma mensagem de erro segura de uma resposta de API pra exibir ao
 * usuário, sem vazar detalhes internos quando o backend não retorna uma
 * mensagem estruturada.
 */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError<{ message: string | string[] | undefined }>(error)) {
    const message = error.response?.data?.message;
    if (Array.isArray(message)) {
      return message[0] ?? fallback;
    }
    if (typeof message === "string") {
      return message;
    }
  }
  return fallback;
}

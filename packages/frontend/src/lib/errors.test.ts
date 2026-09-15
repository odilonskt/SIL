import axios, { AxiosError } from "axios";
import { getApiErrorMessage } from "./errors";

function makeAxiosError(data?: unknown, status = 400): AxiosError {
  const error = new AxiosError("Request failed");
  error.response = {
    data,
    status,
    statusText: "Bad Request",
    headers: {},
    config: { headers: new axios.AxiosHeaders() },
  };
  return error;
}

describe("getApiErrorMessage", () => {
  it("retorna a mensagem quando o backend responde com message: string", () => {
    const error = makeAxiosError({ message: "Credenciais inválidas" });
    expect(getApiErrorMessage(error, "fallback")).toBe("Credenciais inválidas");
  });

  it("retorna a primeira mensagem quando o backend responde com message: string[] (erros de validação)", () => {
    const error = makeAxiosError({ message: ["campo obrigatório", "outro erro"] });
    expect(getApiErrorMessage(error, "fallback")).toBe("campo obrigatório");
  });

  it("usa o fallback quando message é um array vazio", () => {
    const error = makeAxiosError({ message: [] });
    expect(getApiErrorMessage(error, "fallback")).toBe("fallback");
  });

  it("usa o fallback quando a resposta não tem um campo message estruturado", () => {
    const error = makeAxiosError({ error: "Internal Server Error" });
    expect(getApiErrorMessage(error, "fallback")).toBe("fallback");
  });

  it("usa o fallback pra um erro que não é do axios (nunca vaza detalhes internos)", () => {
    expect(getApiErrorMessage(new Error("stack trace sensível"), "fallback")).toBe(
      "fallback",
    );
    expect(getApiErrorMessage("string qualquer", "fallback")).toBe("fallback");
    expect(getApiErrorMessage(null, "fallback")).toBe("fallback");
  });
});

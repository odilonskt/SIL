import axios, { AxiosError } from "axios";

import { getApiErrorMessage, getApiErrorStatus } from "./errors";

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
    expect(getApiErrorMessage(new Error("stack trace sensível"), "fallback")).toBe("fallback");
    expect(getApiErrorMessage("string qualquer", "fallback")).toBe("fallback");
    expect(getApiErrorMessage(null, "fallback")).toBe("fallback");
  });
});

describe("getApiErrorMessage por status", () => {
  it.each([
    [400, "Email já em uso"],
    [409, "Já existe"],
    [422, "Campo inválido"],
    [403, "Limite de 30 publicações por mês do seu plano atingido"],
    [429, "Muitas requisições"],
    [501, "Link da Amazon: gere pelo SiteStripe e cole aqui"],
  ])("repassa o texto do servidor em %i", (status, message) => {
    expect(getApiErrorMessage(makeAxiosError({ message }, status), "fallback")).toBe(message);
  });

  it.each([500, 502, 503])("usa o fallback em %i, sem vazar o texto interno", (status) => {
    const error = makeAxiosError({ message: "connect ECONNREFUSED 10.0.0.5:5432" }, status);
    expect(getApiErrorMessage(error, "fallback")).toBe("fallback");
  });

  it.each([401, 404, 418])("usa o fallback em %i", (status) => {
    expect(getApiErrorMessage(makeAxiosError({ message: "texto" }, status), "fallback")).toBe(
      "fallback"
    );
  });

  it("usa o fallback em erro de rede e em timeout (sem response)", () => {
    expect(getApiErrorMessage(new AxiosError("Network Error", "ERR_NETWORK"), "fallback")).toBe(
      "fallback"
    );
    expect(getApiErrorMessage(new AxiosError("timeout", "ECONNABORTED"), "fallback")).toBe(
      "fallback"
    );
  });

  it("usa o fallback para message vazia, com 201 caracteres ou que não é string", () => {
    expect(getApiErrorMessage(makeAxiosError({ message: "" }), "fallback")).toBe("fallback");
    expect(getApiErrorMessage(makeAxiosError({ message: "a".repeat(201) }), "fallback")).toBe(
      "fallback"
    );
    expect(getApiErrorMessage(makeAxiosError({ message: 42 }), "fallback")).toBe("fallback");
  });

  it("aceita exatamente 200 caracteres", () => {
    const message = "a".repeat(200);
    expect(getApiErrorMessage(makeAxiosError({ message }), "fallback")).toBe(message);
  });
});

describe("getApiErrorStatus", () => {
  it("devolve o status de um erro do axios e undefined para outro erro", () => {
    expect(getApiErrorStatus(makeAxiosError({}, 401))).toBe(401);
    expect(getApiErrorStatus(new Error("x"))).toBeUndefined();
    expect(getApiErrorStatus(new AxiosError("Network Error", "ERR_NETWORK"))).toBeUndefined();
  });
});

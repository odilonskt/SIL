import api, {
  API_BASE_URL,
  API_TIMEOUT_MS,
  getAvatarUrl,
  getDefaultAvatar,
  getOAuthUrl,
  shouldRedirectToLogin,
} from "./api";

describe("cliente HTTP", () => {
  it("tem timeout, para a tela não ficar no skeleton quando a API não responde", () => {
    expect(API_TIMEOUT_MS).toBeGreaterThan(0);
    expect(api.defaults.timeout).toBe(API_TIMEOUT_MS);
  });
});

describe("getAvatarUrl", () => {
  it("resolve caminho relativo contra a origem da API", () => {
    expect(getAvatarUrl("/uploads/avatars/a.png")).toBe(`${API_BASE_URL}/uploads/avatars/a.png`);
  });

  it("aceita https absoluto e descarta http externo, vazio e esquemas perigosos", () => {
    expect(getAvatarUrl("https://x.test/a.png")).toBe("https://x.test/a.png");
    expect(getAvatarUrl("http://evil.test/a.png")).toBeUndefined();
    expect(getAvatarUrl("javascript:alert(1)")).toBeUndefined();
    expect(getAvatarUrl(null)).toBeUndefined();
  });
});

describe("getOAuthUrl", () => {
  it("monta a URL de autorização OAuth pro provedor informado", () => {
    expect(getOAuthUrl("google")).toMatch(/\/api\/v1\/auth\/google$/);
  });
});

describe("shouldRedirectToLogin", () => {
  it("não redireciona pra /login quando o 401 vem de /auth/me (visitante anônimo em página pública)", () => {
    expect(
      shouldRedirectToLogin({
        response: { status: 401 },
        config: { url: "/auth/me" },
      })
    ).toBe(false);
  });

  it("não redireciona quando o 401 vem de /auth/login (credenciais erradas)", () => {
    expect(
      shouldRedirectToLogin({ response: { status: 401 }, config: { url: "/auth/login" } })
    ).toBe(false);
  });

  it("redireciona pra /login quando um 401 vem de qualquer outra rota (sessão expirada de fato)", () => {
    expect(
      shouldRedirectToLogin({
        response: { status: 401 },
        config: { url: "/products" },
      })
    ).toBe(true);
  });

  it("não redireciona quando não é um 401", () => {
    expect(
      shouldRedirectToLogin({
        response: { status: 500 },
        config: { url: "/products" },
      })
    ).toBe(false);
  });

  it("não quebra quando a resposta ou a config estão ausentes", () => {
    expect(shouldRedirectToLogin({})).toBe(false);
  });
});

describe("getDefaultAvatar", () => {
  it("devolve sempre o mesmo animal para o mesmo id", () => {
    expect(getDefaultAvatar("user-1")).toBe(getDefaultAvatar("user-1"));
    expect(getDefaultAvatar("user-1")).toMatch(/^\/avatars\/\w+\.png$/);
  });

  it("usa os 5 animais e cai no avatar padrão sem id", () => {
    const ids = Array.from({ length: 200 }, (_, i) => `id-${i}`);
    expect(new Set(ids.map((id) => getDefaultAvatar(id))).size).toBe(5);
    expect(getDefaultAvatar()).toBe("/avatar-default.png");
  });
});

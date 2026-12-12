// Teste de navegador do front (Chrome headless) com a API simulada em page.route: páginas públicas, cadastro, login,
// rota protegida e as telas de bots Telegram e Discord. Não precisa de backend, banco nem Redis e não chama Telegram/Discord.
// Uso: suba o front (yarn dev:frontend, :3000), instale uma vez `npm i --no-save playwright-core` e rode
//   BASE=http://localhost:3000 node scripts/e2e-navegador.mjs   (prints em scripts/.e2e-shots/, resultado em .e2e-results.json)
// Nenhuma chamada real ao Telegram/Discord: o backend inteiro é fake aqui.
import { chromium } from "playwright-core";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:3000";
const SHOTS = fileURLToPath(new URL("./.e2e-shots/", import.meta.url));
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const rec = (area, name, ok, detail = "") => {
  results.push({ area, name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} [${area}] ${name}${detail ? " — " + detail : ""}`);
};

const CORS = {
  "access-control-allow-origin": BASE,
  "access-control-allow-credentials": "true",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
};
const json = (route, status, body) =>
  route.fulfill({ status, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify(body) });

const USER = {
  id: "u1", name: "Ana QA", email: "ana@exemplo.com", role: "USER", twoFactorEnabled: false,
  createdAt: "2026-01-01T00:00:00.000Z",
};

/** state.calls guarda as requisições à API; handlers sobrescrevem a resposta por "METODO /caminho". */
async function newPage(browser, { auth = false, handlers = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "pt-BR" });
  const page = await ctx.newPage();
  const state = { calls: [], consoleErrors: [], pageErrors: [] };
  page.on("pageerror", (e) => state.pageErrors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|net::ERR|favicon/i.test(m.text())) state.consoleErrors.push(m.text());
  });
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const path = new URL(req.url()).pathname.replace("/api/v1", "");
    const key = `${req.method()} ${path}`;
    let body = null;
    try { body = req.postDataJSON(); } catch { /* sem corpo */ }
    state.calls.push({ key, body });
    if (handlers[key]) return handlers[key](route, body);
    if (key === "GET /status") return json(route, 200, { status: "ok", timestamp: "2026-12-11T00:00:00Z", services: { api: "up", database: "up", redis: "up" } });
    if (key === "GET /auth/me") return auth ? json(route, 200, USER) : json(route, 401, { message: "Unauthorized" });
    if (req.method() === "GET") return json(route, 200, []);
    return json(route, 200, {});
  });
  return { ctx, page, state };
}

const F = async (loc, v) => { for (let i = 0; i < 6; i++) { await loc.fill(v); if ((await loc.inputValue()) === v) return; await new Promise((r) => setTimeout(r, 800)); } };
const settle = async (page) => { await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(1500); };
const shot = (page, name) => page.screenshot({ path: `${SHOTS}${name}.png`, fullPage: true });

async function run(area, name, fn) {
  try { await fn(); } catch (e) { rec(area, name, false, String(e.message).split("\n")[0]); }
}

const browser = await chromium.launch({ channel: "chrome", headless: true });

// A. Páginas públicas
for (const p of ["/", "/login", "/register", "/forgot-password", "/precos", "/terms", "/privacy", "/help", "/blog", "/docs", "/status"]) {
  await run("publico", p, async () => {
    const { ctx, page, state } = await newPage(browser);
    const res = await page.goto(BASE + p, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    const h1 = await page.locator("h1").count();
    const status = res?.status() ?? 0;
    const bad = [];
    if (status >= 400) bad.push(`HTTP ${status}`);
    if (state.pageErrors.length) bad.push(`pageerror: ${state.pageErrors[0].slice(0, 120)}`);
    if (state.consoleErrors.length) bad.push(`console.error: ${state.consoleErrors[0].slice(0, 120)}`);
    if (h1 !== 1) bad.push(`h1 count=${h1}`);
    rec("publico", p, bad.length === 0, bad.join(" | "));
    if (["/", "/login", "/register", "/precos"].includes(p)) await shot(page, `pub${p.replace(/\//g, "_") || "_home"}`);
    await ctx.close();
  });
}

// B. Cadastro: senha curta (issue #922)
await run("cadastro", "senha de 9 caracteres é barrada na tela", async () => {
  const { ctx, page, state } = await newPage(browser);
  await page.goto(BASE + "/register", { waitUntil: "domcontentloaded" }); await settle(page);
  await F(page.getByLabel("Nome completo"), "Ana Silva");
  await F(page.getByLabel("Email"), "ana@exemplo.com");
  await F(page.getByLabel("Senha", { exact: true }), "Senha@123");
  await F(page.getByLabel("Confirmar senha"), "Senha@123");
  await page.getByRole("checkbox", { name: /Eu concordo/ }).click();
  await page.getByRole("button", { name: /^Criar conta/ }).click();
  await page.waitForTimeout(800);
  const text = await page.locator("body").innerText();
  const posted = state.calls.some((c) => c.key === "POST /auth/register");
  const mentions10 = /pelo menos 10 caracteres/i.test(text);
  rec("cadastro", "senha de 9 caracteres é barrada na tela", mentions10 && !posted,
    `mensagem com 10: ${mentions10}; POST /auth/register enviado: ${posted}; texto do mínimo: ${(text.match(/pelo menos \d+ caracteres/gi) || []).join(", ")}`);
  await shot(page, "cadastro_senha_9");
  await ctx.close();
});

// C. Login com erro da API
await run("login", "credencial errada mostra erro em português, sem quebrar", async () => {
  const { ctx, page, state } = await newPage(browser, {
    handlers: { "POST /auth/login": (r) => json(r, 401, { message: "E-mail ou senha incorretos" }) },
  });
  await page.goto(BASE + "/login", { waitUntil: "domcontentloaded" }); await settle(page);
  await F(page.getByLabel("Email"), "ana@exemplo.com");
  await F(page.getByLabel("Senha", { exact: true }), "Errada@12345");
  await page.getByRole("button", { name: /entrar/i }).first().click();
  await page.waitForTimeout(800);
  const alert = await page.getByRole("alert").filter({ hasText: /./ }).first().innerText().catch(() => "");
  rec("login", "credencial errada mostra erro em português, sem quebrar", /incorretos|inválid/i.test(alert) && state.pageErrors.length === 0, `alerta: "${alert}"`);
  await shot(page, "login_erro");
  await ctx.close();
});

// D. Rota protegida sem sessão
await run("auth", "/bots/telegram sem sessão vai para /login", async () => {
  const { ctx, page } = await newPage(browser, { handlers: { "GET /automation/connections": (r) => json(r, 401, { message: "Unauthorized" }) } });
  await page.goto(BASE + "/bots/telegram", { waitUntil: "domcontentloaded" }); await settle(page);
  await page.waitForURL(/\/login/, { timeout: 15000 }).catch(() => {});
  rec("auth", "/bots/telegram sem sessão vai para /login", /\/login/.test(page.url()), page.url());
  await ctx.close();
});

// E. Bots Telegram e Discord (sessão simulada)
const CONNECTIONS = {
  TELEGRAM: [{ id: "c1", platform: "TELEGRAM", label: "Bot ofertas", isActive: true, createdAt: "2026-01-01T00:00:00.000Z" }],
  DISCORD: [{ id: "c2", platform: "DISCORD", label: "Servidor promo", isActive: true, createdAt: "2026-01-01T00:00:00.000Z" }],
};
for (const [platform, title, path, secretField, secretValue] of [
  ["TELEGRAM", "Telegram", "/bots/telegram", "botToken", "123456:ABC-fake-token"],
  ["DISCORD", "Discord", "/bots/discord", "webhookUrl", "https://discord.com/api/webhooks/1/fake"],
]) {
  let list = [...CONNECTIONS[platform]];
  const mk = (testBody) => ({
    "GET /automation/connections": (r) => json(r, 200, list),
    ["POST /automation/bots/" + list[0].id + "/test"]: (r) => json(r, 200, testBody),
    ["PUT /automation/connections/" + list[0].id]: (r, b) => { list = list.map((c) => ({ ...c, isActive: b.isActive })); return json(r, 200, {}); },
    "POST /automation/connections": (r, b) => { list = [...list, { id: "new", platform, label: b.label, isActive: true, createdAt: "2026-01-02T00:00:00.000Z" }]; return json(r, 201, list.at(-1)); },
  });

  await run(`bot-${title}`, "lista, testar (ok) e pausar", async () => {
    const { ctx, page, state } = await newPage(browser, { auth: true, handlers: mk({ ok: true, message: "Bot respondeu: tudo certo" }) });
    await page.goto(BASE + path, { waitUntil: "domcontentloaded" }); await settle(page);
    await page.getByText("Bot ofertas").or(page.getByText("Servidor promo")).first().waitFor({ timeout: 20000 });
    await shot(page, `bot_${title}_lista`);
    await page.getByRole("button", { name: "Testar" }).click();
    const status = await page.getByRole("status").filter({ hasText: /tudo certo/ }).first().innerText({ timeout: 5000 }).catch(() => "");
    rec(`bot-${title}`, "testar mostra o resultado da API", /tudo certo/.test(status), status);
    await page.getByRole("button", { name: "Pausar" }).click();
    await page.getByText("Pausado").waitFor({ timeout: 5000 }).catch(() => {});
    const paused = await page.getByText("Pausado").count();
    rec(`bot-${title}`, "pausar chama PUT e a lista mostra Pausado", paused > 0 && state.calls.some((c) => c.key.startsWith("PUT /automation/connections/")), `badge Pausado: ${paused}`);
    await ctx.close();
  });

  await run(`bot-${title}`, "testar com falha mostra erro", async () => {
    const { ctx, page } = await newPage(browser, { auth: true, handlers: mk({ ok: false, message: "Token inválido ou bot sem permissão" }) });
    await page.goto(BASE + path, { waitUntil: "domcontentloaded" }); await settle(page);
    await page.getByRole("button", { name: "Testar" }).click({ timeout: 20000 });
    const msg = await page.getByRole("status").filter({ hasText: /inválido|permissão/ }).first().innerText({ timeout: 5000 }).catch(() => "");
    rec(`bot-${title}`, "falha do teste aparece na tela", /inválido|permissão/.test(msg), msg);
    await shot(page, `bot_${title}_teste_falha`);
    await ctx.close();
  });

  await run(`bot-${title}`, "conectar novo bot envia credencial e não a devolve na tela", async () => {
    const { ctx, page, state } = await newPage(browser, { auth: true, handlers: mk({ ok: true, message: "ok" }) });
    await page.goto(BASE + path, { waitUntil: "domcontentloaded" }); await settle(page);
    await page.getByRole("button", { name: new RegExp(`Conectar ${title}`) }).first().click({ timeout: 20000 });
    const dialog = page.getByRole("dialog");
    await dialog.waitFor({ timeout: 5000 });
    // vazio: valida antes de enviar?
    const submitBtn = dialog.getByRole("button", { name: /^Conectar$/ });
    const emptyDisabled = await submitBtn.isDisabled();
    const reason = await dialog.locator("#connection-blocked-reason").innerText().catch(() => "");
    const emptyPosted = !emptyDisabled && state.calls.some((c) => c.key === "POST /automation/connections");
    rec(`bot-${title}`, "botão Conectar fica desabilitado com o motivo escrito enquanto falta dado", emptyDisabled && reason.length > 0, `motivo: "${reason}"`);
    await shot(page, `bot_${title}_form_vazio`);
    await F(dialog.locator("#label"), `Novo ${title}`);
    await F(dialog.locator(`#${secretField}`), secretValue);
    if (platform === "TELEGRAM") await F(dialog.locator("#chatId"), "-100123456789");
    await shot(page, `bot_${title}_form_preenchido`);
    await submitBtn.click({ timeout: 8000 });
    await page.getByText(`Novo ${title}`).first().waitFor({ timeout: 8000 });
    const post = state.calls.find((c) => c.key === "POST /automation/connections");
    const shown = await page.locator("body").innerText();
    rec(`bot-${title}`, "formulário vazio não envia", !emptyPosted, `POST com form vazio: ${emptyPosted}`);
    rec(`bot-${title}`, "conectar envia o payload certo", !!post && post.body.platform === platform && JSON.parse(post.body.credential)[secretField] === secretValue, JSON.stringify({ platform: post?.body?.platform, label: post?.body?.label, credential: "<JSON com " + Object.keys(JSON.parse(post?.body?.credential ?? "{}")).join(",") + ">" }));
    rec(`bot-${title}`, "segredo não aparece na lista depois de salvo", !shown.includes(secretValue), "");
    await shot(page, `bot_${title}_depois_de_conectar`);
    await ctx.close();
  });

  await run(`bot-${title}`, "API fora do ar: mostra erro e não quebra", async () => {
    const { ctx, page, state } = await newPage(browser, { auth: true, handlers: { "GET /automation/connections": (r) => json(r, 500, { message: "Erro interno" }) } });
    await page.goto(BASE + path, { waitUntil: "domcontentloaded" }); await settle(page);
    const alert = await page.getByRole("alert").filter({ hasText: /./ }).first().innerText({ timeout: 20000 }).catch(() => "");
    rec(`bot-${title}`, "erro 500 da lista vira alerta legível", alert.length > 0 && state.pageErrors.length === 0, `alerta: "${alert}"`);
    await shot(page, `bot_${title}_api_500`);
    await ctx.close();
  });
}

// E2. /status quando o balanceador devolve 502 com corpo HTML (backend fora do ar)
await run("status", "502 com corpo HTML não derruba a página /status", async () => {
  const { ctx, page, state } = await newPage(browser, {
    handlers: { "GET /status": (r) => r.fulfill({ status: 502, headers: { ...CORS, "content-type": "text/html" }, body: "<html><body><h1>502 Bad Gateway</h1></body></html>" }) },
  });
  await page.goto(BASE + "/status", { waitUntil: "domcontentloaded" }); await settle(page);
  const body = await page.locator("body").innerText();
  const crashed = state.pageErrors.length > 0 || state.consoleErrors.some((e) => /TypeError|not valid as a React child/.test(e));
  rec("status", "502 com corpo HTML não derruba a página /status", !crashed && /indispon|fora|degrad|erro|não foi possível/i.test(body), `crash: ${crashed}; erro: ${(state.consoleErrors[0] || state.pageErrors[0] || "").slice(0, 110)}`);
  await shot(page, "status_502_html");
  await ctx.close();
});

// F. Mobile: hub de bots sem rolagem horizontal
await run("responsivo", "/bots no celular sem rolagem horizontal", async () => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 800 }, isMobile: true });
  const page = await ctx.newPage();
  await page.route("**/api/v1/**", (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: CORS }) : r.request().url().endsWith("/auth/me") ? json(r, 200, USER) : json(r, 200, [])));
  await page.goto(BASE + "/bots", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  rec("responsivo", "/bots no celular sem rolagem horizontal", overflow <= 1, `overflow=${overflow}px`);
  await shot(page, "bots_mobile");
  await ctx.close();
});

await browser.close();
fs.writeFileSync(fileURLToPath(new URL("./.e2e-results.json", import.meta.url)), JSON.stringify(results, null, 2));
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} passaram`);
if (results.some((r) => r.ok === false)) process.exitCode = 1;

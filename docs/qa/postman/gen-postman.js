// Gera a coleção Postman a partir dos controllers do backend (leitura estática, sem subir o app).
const fs = require('fs');
const path = require('path');

const SRC = process.argv[2];
const OUT = process.argv[3];

function walk(dir, acc = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (f.name === 'node_modules') continue;
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}
const files = walk(SRC);
const controllers = files.filter((f) => f.endsWith('.controller.ts'));
// ---------- DTOs: resolvidos pelos imports do controller (dois módulos podem ter o mesmo nome de classe) ----------
const dtoFiles = files.filter((f) => /dto.*\.ts$|\.dto\.ts$/.test(f) && !f.endsWith('.spec.ts'));
const fileCache = new Map();
function braceBody(src, from) {
  let i = from, depth = 1;
  while (i < src.length && depth) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') depth--;
    i++;
  }
  return src.slice(from, i - 1);
}
function fileClasses(file) {
  if (fileCache.has(file)) return fileCache.get(file);
  const map = new Map();
  fileCache.set(file, map);
  const src = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  for (const m of src.matchAll(/class\s+(\w+)(?:\s+extends\s+(\w+))?[^{]*\{/g)) {
    map.set(m[1], { name: m[1], file, parent: m[2], body: braceBody(src, m.index + m[0].length) });
  }
  return map;
}
function importedFile(file, name) {
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*'(\.[^']*)'/g)) {
    if (!m[1].split(',').some((x) => x.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0] === name)) continue;
    const base = path.resolve(path.dirname(file), m[2]);
    return [`${base}.ts`, path.join(base, 'index.ts')].find((p) => fs.existsSync(p));
  }
  return undefined;
}
let globalClasses;
function findClass(name, fromFile) {
  const own = fileClasses(fromFile).get(name);
  if (own) return own;
  const imp = fromFile && importedFile(fromFile, name);
  const viaImport = imp && fileClasses(imp).get(name);
  if (viaImport) return viaImport;
  globalClasses ??= new Map();
  if (!globalClasses.size) {
    for (const f of dtoFiles) for (const [n, c] of fileClasses(f)) if (!globalClasses.has(n)) globalClasses.set(n, c);
  }
  return globalClasses.get(name);
}

// Propriedades de uma classe de DTO, com as herdadas (a do filho vence). `chain` evita ciclo de herança.
function props(entry, chain = new Set()) {
  if (!entry || chain.has(entry)) return [];
  chain.add(entry);
  const out = new Map();
  if (entry.parent) for (const p of props(findClass(entry.parent, entry.file), chain)) out.set(p.prop, p);
  // Lê linha a linha: decoradores se acumulam até a linha da propriedade (sem regex com backtracking).
  const propRe = /^\s*(?:readonly\s+)?(\w+)(\?)?!?\s*:\s*([^;=]+)[;=]/;
  let buf = '';
  for (const line of entry.body.split('\n')) {
    const pm = propRe.exec(line);
    if (!pm) { buf += line + '\n'; continue; }
    out.set(pm[1], { prop: pm[1], optional: !!pm[2] || /@IsOptional\(/.test(buf), decos: buf, type: pm[3].trim(), file: entry.file });
    buf = '';
  }
  return [...out.values()];
}

// ---------- exemplo de corpo a partir do DTO (class-validator) ----------
function scalar({ prop, decos, type }) {
  if (/@IsEmail/.test(decos)) return '{{qaEmail}}';
  if (/@IsUrl/.test(decos)) return 'https://example.com/produto';
  if (/@IsUUID/.test(decos)) return '00000000-0000-4000-8000-000000000000';
  const en = /@IsEnum\(\s*(\w+)/.exec(decos);
  if (en) return `<${en[1]}>`;
  if (/@IsBoolean/.test(decos) || type === 'boolean') return true;
  if (/@IsInt|@IsNumber|@Min\(|@Max\(/.test(decos) || type === 'number') return 1;
  if (/@IsDate|@IsISO8601/.test(decos)) return new Date(Date.now() + 864e5).toISOString();
  if (/password/i.test(prop)) return '{{qaPassword}}';
  return 'string';
}
function sample(name, file, seen = new Set()) {
  const entry = findClass(name, file);
  if (!entry || seen.has(entry)) return {};
  seen.add(entry);
  const out = {};
  for (const p of props(entry)) {
    if (p.optional) continue;
    const isArr = /@IsArray\(/.test(p.decos) || /\[\]$/.test(p.type);
    const base = { ...p, type: p.type.replace(/\[\]$/, '') };
    const one = /@ValidateNested/.test(p.decos) && /^\w+$/.test(base.type) && findClass(base.type, p.file)
      ? sample(base.type, p.file, seen)
      : scalar(base);
    out[p.prop] = isArr ? [one] : one;
  }
  return out;
}
// Campos de uma query: todos, inclusive os @IsOptional (a maioria dos filtros é opcional).
const queryFields = (name, file) => props(findClass(name, file)).map((p) => p.prop);

// ---------- parsing dos controllers ----------
// `src[open]` é "(": devolve o índice logo depois do ")" correspondente (ignora parênteses dentro de strings).
function balanced(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === '\\') i++;
    } else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i + 1;
  }
  return src.length;
}
// Decoradores `@Nome(...)` em sequência a partir de `pos`; devolve o texto e onde parou.
function decoratorsFrom(src, pos) {
  let text = '';
  for (;;) {
    const dm = /^\s*@(\w+)/.exec(src.slice(pos));
    if (!dm) return { text, end: pos };
    let p = pos + dm[0].length;
    if (src[p] === '(') p = balanced(src, p);
    text += src.slice(pos, p);
    pos = p;
  }
}
const HTTP = ['Get', 'Post', 'Put', 'Patch', 'Delete'];
// Webhooks assinados: sem a assinatura a rota rejeita (código lido em cada controller).
// Leituras públicas com fixture de sucesso conhecida: rodam sem o cookie jar e exigem 2xx.
const ANON_OK = ['api/v1/categories', 'api/v1/status'];
const SIGNED_WEBHOOKS = { 'discord-bot/interactions': [401], 'payments/webhooks/mercadopago': [400], 'telegram-bot/webhook': [403, 429] };
const folders = [];
let total = 0;
for (const file of controllers) {
  const src = fs.readFileSync(file, 'utf8');
  const cmRe = /((?:@\w+(?:\([^)]*\))?\s*)*)@Controller\(\s*(?:'([^']*)'|\{[^}]*path:\s*'([^']*)'[^}]*\}|)\s*\)((?:\s*@\w+(?:\([^)]*\))?)*)\s*export class (\w+)/g;
  const cms = [...src.matchAll(cmRe)];
  for (let ci = 0; ci < cms.length; ci++) {
  const cm = cms[ci];
  const segEnd = ci + 1 < cms.length ? cms[ci + 1].index : src.length;
  const classDecos = (cm[1] || '') + (cm[4] || '');
  const prefix = cm[2] ?? cm[3] ?? '';
  const cls = cm[5];
  const classPublic = /@Public\(/.test(classDecos);
  const classRoles = (/@Roles\(([^)]*)\)/.exec(classDecos) || [])[1];
  const bodyStart = cm.index + cm[0].length;
  const rest = src.slice(bodyStart, segEnd);
  const items = [];
  const verbRe = new RegExp(`@(${HTTP.join('|')})\\(`, 'g');
  let prevEnd = 0;
  let m;
  while ((m = verbRe.exec(rest))) {
    const argsOpen = m.index + m[0].length - 1;
    const argsEnd = balanced(rest, argsOpen);
    const sub = (/^\(\s*'([^']*)'/.exec(rest.slice(argsOpen, argsEnd)) || [])[1] || '';
    const { text: after, end } = decoratorsFrom(rest, argsEnd);
    const sm = /^\s*(?:(?:public|private|protected)\s+)?(?:async\s+)?(\w+)\s*\(/.exec(rest.slice(end));
    if (!sm) continue;
    const parOpen = end + sm[0].length - 1;
    const parEnd = balanced(rest, parOpen);
    const params = rest.slice(parOpen + 1, parEnd - 1);
    // Decoradores do método ficam depois do `}` que fecha o método anterior (indentação do Nest).
    const region = rest.slice(prevEnd, m.index);
    // Só o `}` sozinho na linha fecha o método; `})` fecha um decorador Swagger de várias linhas.
    const cuts = [...region.matchAll(/\n  \}\r?\n/g)];
    const before = cuts.length ? region.slice(cuts[cuts.length - 1].index + 4) : region;
    prevEnd = parEnd;
    const verb = m[1];
    const fn = sm[1];
    const decos = before + after;
    const isPublic = classPublic || /@Public\(/.test(decos);
    const apiKey = /ApiKeyGuard/.test(classDecos + decos);
    const roles = (/@Roles\(([^)]*)\)/.exec(decos) || [])[1] || classRoles;
    const full = ['api/v1', prefix, sub].filter(Boolean).join('/').replace(/\/+/g, '/');
    const fileField = (/File(?:s)?Interceptor\(\s*'(\w+)'/.exec(decos) || [])[1];
    const hasFile = /FileInterceptor|FilesInterceptor/.test(decos);
    const bodyType = (/@Body\(\)\s*\w+:\s*(\w+)/.exec(params) || [])[1];
    const queryNames = [...params.matchAll(/@Query\(\s*'(\w+)'/g)].map((x) => x[1]);
    const queryDto = (/@Query\(\)\s*\w+:\s*(\w+)/.exec(params) || [])[1];
    const query = queryDto ? queryFields(queryDto, file) : queryNames;
    const body = bodyType ? sample(bodyType, file) : null;
    items.push({ verb: verb.toUpperCase(), path: full, fn, isPublic, apiKey, roles, hasFile, fileField: fileField || 'file', bodyType, body, query });
  }
  if (items.length) {
    folders.push({ name: prefix || 'raiz', cls, items });
    total += items.length;
  }
  }
}

// ---------- coleção ----------
const stripRoles = (r) => (r ? r.replace(/['"\s]/g, '') : '');
// Parâmetros de rota que terminam em "id" viram variável própria ({{targetId}}), editável no ambiente.
const pathVars = new Set();
// O corpo vira JSON no script (JSON.stringify): senha com aspas não quebra o JSON como numa troca de texto.
const CRED = { '{{qaEmail}}': "pm.environment.get('qaEmail')", '{{qaPassword}}': "pm.environment.get('qaPassword')", '{{qaPasswordErrada}}': "(pm.environment.get('qaPassword') || '') + '-errada'" };
// Lê o corpo atual (com as edições do QA), troca só os marcadores de credencial e reserializa com JSON.stringify.
const credsPrereq = (body) => {
  const keys = Object.keys(body || {}).filter((k) => CRED[body[k]]);
  if (!keys.length) return [];
  return [{ listen: 'prerequest', script: { type: 'text/javascript', exec: [
    `let b; try { b = JSON.parse(pm.request.body.raw); } catch (e) { b = null; }`,
    `if (b) {`,
    ...keys.map((k) => `  if (b[${JSON.stringify(k)}] === ${JSON.stringify(body[k])}) b[${JSON.stringify(k)}] = ${CRED[body[k]]};`),
    `  pm.request.body.update(JSON.stringify(b));`,
    `}`,
  ] } }];
};
function toRequest(it) {
  const segs = it.path.split('/').filter(Boolean);
  const variable = segs.filter((s) => s.startsWith(':')).map((s) => {
    const key = s.slice(1);
    if (!/id$/i.test(key)) return { key, value: '1' };
    if (key !== 'id') pathVars.add(key);
    return { key, value: `{{${key}}}` };
  });
  const hasBody = ['POST', 'PUT', 'PATCH'].includes(it.verb) && !it.hasFile;
  const body = hasBody ? it.body || {} : null;
  const webhook = Object.entries(SIGNED_WEBHOOKS).find(([p]) => it.path.endsWith(`/${p}`));
  const keyed = it.apiKey && it.verb === 'GET' && !it.path.includes('/:');
  // Handlers de /auth são públicos mas respondem 401 por regra própria (ex.: sessão 2FA ausente).
  const authHandler = it.path.startsWith('api/v1/auth/');
  const anon = it.isPublic && it.verb === 'GET' && ANON_OK.includes(it.path);
  const tag = it.apiKey ? 'protegida por API key (header X-API-Key)' : it.isPublic ? 'público' : stripRoles(it.roles) ? `roles: ${stripRoles(it.roles)}` : 'autenticado';
  const expect = webhook
    ? `sem assinatura válida responde ${webhook[1].join(' ou ')}`
    : it.apiKey
      ? 'sem a key responde 401; com key válida e plano com acesso responde 2xx'
      : it.isPublic ? (authHandler ? 'o próprio handler decide o 401 (ex.: sessão de 2FA ausente); não deve exigir login' : anon ? 'sem cookie responde 2xx' : 'não deve responder 401/403') : 'sem login responde 401';
  const tests = [
    `pm.test('sem erro de servidor (5xx)', () => pm.expect(pm.response.code).to.be.below(500));`,
    `pm.test('tempo < 2s', () => pm.expect(pm.response.responseTime).to.be.below(2000));`,
    ...(webhook ? [`pm.test('sem assinatura: rejeitado (${webhook[1].join('/')})', () => pm.expect(pm.response.code).to.be.oneOf([${webhook[1].join(', ')}]));`] : []),
    ...(keyed ? [`if (pm.environment.get('apiKey')) pm.test('API key configurada: 2xx', () => pm.expect(pm.response.code).to.be.within(200, 299));`] : []),
    ...(anon ? [`pm.test('acesso anônimo (sem cookie): 2xx', () => pm.expect(pm.response.code).to.be.within(200, 299));`] : []),
    ...(it.isPublic && !anon && !authHandler && !it.apiKey && !webhook ? [`pm.test('rota pública: não exige login (nem 401 nem 403)', () => pm.expect(pm.response.code).to.not.be.oneOf([401, 403]));`] : []),
  ];
  const req = {
    name: `${it.verb} /${segs.slice(2).join('/')}`.trim(),
    event: [...credsPrereq(body), { listen: 'test', script: { type: 'text/javascript', exec: tests } }],
    ...(anon ? { protocolProfileBehavior: { disableCookies: true } } : {}),
    request: {
      method: it.verb,
      header: hasBody ? [{ key: 'Content-Type', value: 'application/json' }] : [],
      url: {
        raw: `{{baseUrl}}/${segs.join('/')}`,
        host: ['{{baseUrl}}'],
        path: segs,
        ...(variable.length ? { variable } : {}),
        ...(it.query.length ? { query: it.query.map((q) => ({ key: q, value: '', disabled: true })) } : {}),
      },
      ...(hasBody ? { body: { mode: 'raw', raw: JSON.stringify(body, null, 2), options: { raw: { language: 'json' } } } } : {}),
      ...(it.hasFile ? { body: { mode: 'formdata', formdata: [{ key: it.fileField, type: 'file', src: [] }] } } : {}),
      description: `Acesso: ${tag}. Teste manual: ${expect}.${it.bodyType ? ` DTO: ${it.bodyType} (corpo de exemplo gerado; ajuste valores e enums).` : ''} Handler: ${it.fn}.`,
    },
  };
  return req;
}

const js = (...l) => ({ type: 'text/javascript', exec: l });
const post = (name, urlPath, body, test) => ({
  name,
  event: [...credsPrereq(body), { listen: 'test', script: js(...test) }],
  request: {
    method: 'POST',
    header: [{ key: 'Content-Type', value: 'application/json' }],
    url: { raw: `{{baseUrl}}/${urlPath}`, host: ['{{baseUrl}}'], path: urlPath.split('/') },
    body: { mode: 'raw', raw: JSON.stringify(body, null, 2), options: { raw: { language: 'json' } } },
  },
});
const get = (name, urlPath, test) => ({
  name,
  event: [{ listen: 'test', script: js(...test) }],
  request: { method: 'GET', header: [], url: { raw: `{{baseUrl}}/${urlPath}`, host: ['{{baseUrl}}'], path: urlPath.split('/') } },
});

const withPre = (item, line) => ({ ...item, event: [{ listen: 'prerequest', script: js(line) }, ...item.event] });

const flow = {
  name: '00 - Fluxo de QA (rodar em ordem)',
  description: 'Rode esta pasta primeiro (Run folder). O login grava o cookie access_token no cookie jar do Postman; as demais pastas reutilizam. Requer a conta de QA já confirmada (ver README).',
  item: [
    // Começa sem sessão de uma rodada anterior (o cookie jar do Postman ficaria com o access_token).
    withPre(get('Status da API (health)', 'api/v1/status', [
      `pm.test('API no ar (200)', () => pm.response.to.have.status(200));`,
    ]), `try { pm.cookies.jar().clear(pm.environment.get('baseUrl'), () => {}); } catch (e) {}`),
    get('Sem login: /auth/me responde 401', 'api/v1/auth/me', [
      `pm.test('401 sem cookie', () => pm.response.to.have.status(401));`,
    ]),
    post('Login com senha errada: 401', 'api/v1/auth/login', { email: '{{qaEmail}}', password: '{{qaPasswordErrada}}' }, [
      `pm.test('senha errada é rejeitada (401)', () => pm.response.to.have.status(401));`,
    ]),
    post('Login com corpo inválido: 400', 'api/v1/auth/login', { email: 'nao-e-email', password: 'x', extra: true }, [
      `pm.test('validação rejeita (400)', () => pm.response.to.have.status(400));`,
    ]),
    post('Login (conta QA)', 'api/v1/auth/login', { email: '{{qaEmail}}', password: '{{qaPassword}}' }, [
      `pm.test('login ok (200/201)', () => pm.expect(pm.response.code).to.be.oneOf([200, 201]));`,
      `pm.test('cookie access_token definido', () => pm.expect(pm.cookies.has('access_token')).to.be.true);`,
      `pm.test('resposta não vaza hash de senha', () => pm.expect(pm.response.text()).to.not.match(/passwordHash|\\$argon2|\\$2[aby]\\$/));`,
    ]),
    get('Logado: /auth/me responde 200', 'api/v1/auth/me', [
      `pm.test('200 com cookie', () => pm.response.to.have.status(200));`,
      `const u = pm.response.json(); pm.test('e-mail confere', () => pm.expect((u.email || (u.user && u.user.email) || '').toLowerCase()).to.eql(pm.environment.get('qaEmail').trim().toLowerCase()));`,
      `pm.environment.set('userId', u.id || (u.user && u.user.id) || '');`,
    ]),
    get('Rota de admin com usuário comum: 403', 'api/v1/analytics/dashboard', [
      `pm.test('usuário comum não acessa o dashboard (403)', () => pm.response.to.have.status(403));`,
    ]),
  ],
};

// O logout apaga a sessão: fica numa pasta à parte, para rodar por último (as outras pastas usam o login da pasta 00).
const cleanup = {
  name: '99 - Encerrar sessão (rodar por último)',
  description: 'Faz logout da conta de QA. Rode só depois de terminar as outras pastas: sem a sessão, as rotas protegidas respondem 401.',
  item: [
    post('Logout', 'api/v1/auth/logout', {}, [
      `pm.test('logout ok', () => pm.expect(pm.response.code).to.be.below(300));`,
    ]),
    get('Após o logout: /auth/me responde 401', 'api/v1/auth/me', [
      `pm.test('sessão encerrada (401)', () => pm.response.to.have.status(401));`,
    ]),
  ],
};

const collection = {
  info: {
    name: 'SIL - API (QA do back-end)',
    description: `Gerada dos controllers do backend (${total} rotas em ${folders.length} módulos). Base: {{baseUrl}} (prefixo api/v1). Autenticação por cookie access_token (login). Rotas /public/* usam o header X-API-Key ({{apiKey}}). Corpos de exemplo vêm dos DTOs: ajuste valores e enums antes de enviar.`,
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  event: [{
    listen: 'prerequest',
    script: js(`if (pm.request.url.getPath().includes('/public-api/') && pm.environment.get('apiKey')) pm.request.headers.upsert({ key: 'X-API-Key', value: pm.environment.get('apiKey') });`),
  }],
  item: [
    flow,
    ...folders
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((f) => ({ name: f.name, description: f.cls, item: f.items.map(toRequest) })),
    cleanup,
  ],
};

const env = {
  name: 'SIL - local',
  values: [
    { key: 'baseUrl', value: 'http://localhost:3001', enabled: true },
    { key: 'qaEmail', value: 'qa@example.com', enabled: true },
    { key: 'qaPassword', value: '', type: 'secret', enabled: true },
    { key: 'apiKey', value: '', type: 'secret', enabled: true },
    { key: 'id', value: '1', enabled: true },
    { key: 'userId', value: '', enabled: true },
    ...[...pathVars].sort().map((key) => ({ key, value: '1', enabled: true })),
  ],
  _postman_variable_scope: 'environment',
};

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'sil-api.postman_collection.json'), JSON.stringify(collection, null, 2));
fs.writeFileSync(path.join(OUT, 'sil-local.postman_environment.json'), JSON.stringify(env, null, 2));
console.log(`${total} rotas, ${folders.length} pastas`);

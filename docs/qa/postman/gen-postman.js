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
const dtoFiles = files.filter((f) => /dto.*\.ts$|\.dto\.ts$/.test(f) && !f.endsWith('.spec.ts'));
const dtoSrc = dtoFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

// ---------- exemplo de corpo a partir do DTO (class-validator) ----------
function classBody(name) {
  const m = new RegExp(`class\\s+${name}\\b[^{]*\\{`).exec(dtoSrc);
  if (!m) return null;
  let i = m.index + m[0].length, depth = 1;
  const start = i;
  while (i < dtoSrc.length && depth) {
    if (dtoSrc[i] === '{') depth++;
    else if (dtoSrc[i] === '}') depth--;
    i++;
  }
  return dtoSrc.slice(start, i - 1);
}
function sample(name, seen = new Set()) {
  if (seen.has(name)) return {};
  seen.add(name);
  const body = classBody(name);
  if (!body) return {};
  const out = {};
  // Lê linha a linha: decoradores se acumulam até a linha da propriedade (sem regex com backtracking).
  const propRe = /^\s*(?:readonly\s+)?(\w+)(\?)?!?\s*:\s*([^;=]+)[;=]/;
  let buf = '';
  for (const line of body.split('\n')) {
    const pm = propRe.exec(line);
    if (!pm) { buf += line + '\n'; continue; }
    const decos = buf;
    buf = '';
    const [, prop, optional, type] = pm;
    if ((optional && !decos.trim()) || /@IsOptional\(/.test(decos)) continue;
    const t = type.trim();
    let v = 'string';
    if (/@IsEmail/.test(decos)) v = '{{qaEmail}}';
    else if (/@IsUrl/.test(decos)) v = 'https://example.com/produto';
    else if (/@IsUUID/.test(decos)) v = '00000000-0000-4000-8000-000000000000';
    else if (/@IsEnum\(\s*(\w+)/.test(decos)) v = `<${/@IsEnum\(\s*(\w+)/.exec(decos)[1]}>`;
    else if (/@IsBoolean/.test(decos) || t === 'boolean') v = true;
    else if (/@IsInt|@IsNumber|@Min\(|@Max\(/.test(decos) || t === 'number') v = 1;
    else if (/@IsArray|\[\]$/.test(decos + t)) v = [];
    else if (/@IsDate|@IsISO8601/.test(decos)) v = new Date(Date.now() + 864e5).toISOString();
    else if (/password/i.test(prop)) v = '{{qaPassword}}';
    else if (/@ValidateNested/.test(decos) && /\w+/.test(t)) v = sample(t.replace(/\[\]$/, ''), seen);
    out[prop] = v;
  }
  return out;
}

// ---------- parsing dos controllers ----------
const HTTP = ['Get', 'Post', 'Put', 'Patch', 'Delete'];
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
  const re = new RegExp(`((?:\\s*@[\\w]+(?:\\([^)]*\\))?)*)\\s*@(${HTTP.join('|')})\\(\\s*(?:'([^']*)')?\\s*\\)((?:\\s*@\\w+(?:\\([^)]*\\))?)*)\\s*(?:async\\s+)?(\\w+)\\s*\\(([\\s\\S]*?)\\)\\s*(?::[^{]*)?\\{`, 'g');
  const items = [];
  let m;
  while ((m = re.exec(rest))) {
    const [, before, verb, sub = '', after, fn, params] = m;
    const decos = before + after;
    const isPublic = classPublic || /@Public\(/.test(decos) || /@Public\(/.test(rest.slice(Math.max(0, m.index - 120), m.index));
    const roles = (/@Roles\(([^)]*)\)/.exec(decos) || [])[1] || classRoles;
    const full = ['api/v1', prefix, sub].filter(Boolean).join('/').replace(/\/+/g, '/');
    const hasFile = /FileInterceptor|FilesInterceptor/.test(decos);
    const bodyType = (/@Body\(\)\s*\w+:\s*(\w+)/.exec(params) || [])[1];
    const queryNames = [...params.matchAll(/@Query\(\s*'(\w+)'/g)].map((x) => x[1]);
    const queryDto = (/@Query\(\)\s*\w+:\s*(\w+)/.exec(params) || [])[1];
    const query = queryDto ? Object.keys(sample(queryDto)) : queryNames;
    items.push({ verb: verb.toUpperCase(), path: full, fn, isPublic, roles, hasFile, bodyType, query });
  }
  if (items.length) {
    folders.push({ name: prefix || 'raiz', cls, items });
    total += items.length;
  }
  }
}

// ---------- coleção ----------
const stripRoles = (r) => (r ? r.replace(/['"\s]/g, '') : '');
function toRequest(it) {
  const segs = it.path.split('/').filter(Boolean).map((s) => (s.startsWith(':') ? `:${s.slice(1)}` : s));
  const variable = segs.filter((s) => s.startsWith(':')).map((s) => ({ key: s.slice(1), value: s.slice(1).toLowerCase().includes('id') ? '{{id}}' : '1' }));
  const hasBody = ['POST', 'PUT', 'PATCH'].includes(it.verb) && !it.hasFile;
  const body = hasBody && it.bodyType ? sample(it.bodyType) : hasBody ? {} : null;
  const tag = it.isPublic ? 'público' : stripRoles(it.roles) ? `roles: ${stripRoles(it.roles)}` : 'autenticado';
  const expect = it.isPublic ? 'não deve responder 401/403' : 'sem login responde 401';
  const req = {
    name: `${it.verb} /${segs.slice(2).join('/')}`.trim(),
    event: [{
      listen: 'test',
      script: { type: 'text/javascript', exec: [
        `pm.test('sem erro de servidor (5xx)', () => pm.expect(pm.response.code).to.be.below(500));`,
        `pm.test('tempo < 2s', () => pm.expect(pm.response.responseTime).to.be.below(2000));`,
        ...(it.isPublic ? [`pm.test('rota pública: não exige login', () => pm.expect(pm.response.code).to.not.be.oneOf([401]));`] : []),
      ] },
    }],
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
      ...(it.hasFile ? { body: { mode: 'formdata', formdata: [{ key: 'file', type: 'file', src: [] }] } } : {}),
      description: `Acesso: ${tag}. Teste manual: ${expect}.${it.bodyType ? ` DTO: ${it.bodyType} (corpo de exemplo gerado; ajuste valores e enums).` : ''} Handler: ${it.fn}.`,
    },
  };
  return req;
}

const js = (...l) => ({ type: 'text/javascript', exec: l });
const post = (name, urlPath, body, test) => ({
  name,
  event: [{ listen: 'test', script: js(...test) }],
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

const flow = {
  name: '00 - Fluxo de QA (rodar em ordem)',
  description: 'Rode esta pasta primeiro (Run folder). O login grava o cookie access_token no cookie jar do Postman; as demais pastas reutilizam. Requer a conta de QA já confirmada (ver README).',
  item: [
    get('Status da API (health)', 'api/v1/status', [
      `pm.test('API no ar (200)', () => pm.response.to.have.status(200));`,
    ]),
    get('Sem login: /auth/me responde 401', 'api/v1/auth/me', [
      `pm.test('401 sem cookie', () => pm.response.to.have.status(401));`,
    ]),
    post('Login com senha errada: 401', 'api/v1/auth/login', { email: '{{qaEmail}}', password: 'senha-errada-123' }, [
      `pm.test('credenciais inválidas não entram (400/401)', () => pm.expect(pm.response.code).to.be.oneOf([400, 401]));`,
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
      `const u = pm.response.json(); pm.test('e-mail confere', () => pm.expect((u.email || (u.user && u.user.email) || '').toLowerCase()).to.eql(pm.environment.get('qaEmail').toLowerCase()));`,
      `pm.environment.set('userId', u.id || (u.user && u.user.id) || '');`,
    ]),
    get('Rota de admin com usuário comum: 403', 'api/v1/analytics/dashboard', [
      `pm.test('usuário comum não acessa admin (403/404)', () => pm.expect(pm.response.code).to.be.oneOf([403, 404]));`,
    ]),
    post('Logout', 'api/v1/auth/logout', {}, [
      `pm.test('logout ok', () => pm.expect(pm.response.code).to.be.below(300));`,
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
  ],
  _postman_variable_scope: 'environment',
};

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'sil-api.postman_collection.json'), JSON.stringify(collection, null, 2));
fs.writeFileSync(path.join(OUT, 'sil-local.postman_environment.json'), JSON.stringify(env, null, 2));
console.log(`${total} rotas, ${folders.length} pastas`);

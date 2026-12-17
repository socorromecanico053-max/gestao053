'use strict';
/* GESTÃO 053 — Socorro Mecânico 24 Horas 053
   Servidor Node.js puro (zero dependências) + SQLite nativo (node:sqlite).
   Roda com `npm start` na porta process.env.PORT. Pronto para Render/Railway free. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'gestao053';
const SESSION_SECRET = process.env.SESSION_SECRET || ('segredo-' + ADMIN_PASSWORD);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'gestao053.db'));
db.exec(`
CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY,
  collection TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_records_collection ON records(collection);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS counters (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, action TEXT NOT NULL, detail TEXT
);`);

const COLLECTIONS = ['clients','vehicles','appointments','rescues','orders','quotes',
  'transactions','stock','tools','suppliers','trips','services','tasks','goals','closings'];

const DEFAULT_SETTINGS = {
  empresa: 'Socorro Mecânico 24 Horas 053',
  whatsapp: '(19) 99401-6908',
  instagram: '@socorromecanico053',
  site: 'https://socorromecanico24horas053.tiiny.site',
  cidades: 'Campinas, Valinhos, Vinhedo e Indaiatuba',
  custoKm: 0, consumoMedio: 0, precoCombustivel: 0,
  garantiaPadrao: '', mensagens: {}
};
const SEED_SERVICES = ['Socorro mecânico 24 horas','Mecânica a domicílio','Carros flex — linha leve',
  'Motor','Cabeçote','Correia dentada','Suspensão','Freios','Injeção eletrônica',
  'Diagnóstico com scanner','Bateria','Motor de partida','Alternador','Troca de óleo',
  'Revisão preventiva','Embreagem','Arrefecimento (radiador e bomba d’água)',
  'Velas, cabos e bobina','Bomba e filtro de combustível','Limpeza de bicos injetores',
  'Troca de filtros','Check-up antes de viagem'];

function now() { return new Date().toISOString(); }
function uid() { return crypto.randomUUID(); }
function audit(action, detail) {
  try { db.prepare('INSERT INTO audit(at,action,detail) VALUES(?,?,?)').run(now(), action, detail || ''); } catch {}
}
function getSettings() {
  const row = db.prepare("SELECT value FROM settings WHERE key='app'").get();
  if (!row) return { ...DEFAULT_SETTINGS };
  return { ...DEFAULT_SETTINGS, ...JSON.parse(row.value) };
}
function seed() {
  const c = db.prepare("SELECT COUNT(*) AS n FROM records WHERE collection='services'").get();
  if (c.n === 0) {
    const ins = db.prepare('INSERT INTO records(id,collection,data,created_at,updated_at) VALUES(?,?,?,?,?)');
    for (const nome of SEED_SERVICES) {
      ins.run(uid(), 'services', JSON.stringify({ nome, categoria: 'Serviço', descricao: '',
        valorMaoObra: null, tempoEstimado: '', custoEstimado: null, margemDesejada: null, observacoes: '' }), now(), now());
    }
  }
  if (!db.prepare("SELECT value FROM settings WHERE key='app'").get()) {
    db.prepare("INSERT INTO settings(key,value) VALUES('app',?)").run(JSON.stringify(DEFAULT_SETTINGS));
  }
}
seed();

/* ---------- autenticação (cookie assinado) ---------- */
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return body + '.' + sig;
}
function verify(token) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (sig.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!p.exp || p.exp < Date.now()) return null;
    return p;
  } catch { return null; }
}
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function isAuthed(req) { return !!verify(parseCookies(req).g053); }

/* ---------- helpers HTTP ---------- */
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (ch) => { size += ch.length; if (size > 25 * 1024 * 1024) { reject(new Error('payload grande')); req.destroy(); } else chunks.push(ch); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new Error('JSON inválido')); }
    });
    req.on('error', reject);
  });
}
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8', '.png':'image/png', '.jpg':'image/jpeg',
  '.svg':'image/svg+xml', '.ico':'image/x-icon', '.json':'application/json',
  '.webmanifest':'application/manifest+json' };
function serveStatic(req, res, urlPath) {
  let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // SPA fallback
    const index = path.join(PUBLIC_DIR, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME['.html'] });
    return res.end(fs.readFileSync(index));
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': rel === 'index.html' ? 'no-cache' : 'public, max-age=86400' });
  res.end(fs.readFileSync(file));
}

/* ---------- dados ---------- */
function listRecords(collection) {
  return db.prepare('SELECT id,data,created_at,updated_at FROM records WHERE collection=? ORDER BY created_at')
    .all(collection).map(r => ({ id: r.id, ...JSON.parse(r.data), _createdAt: r.created_at, _updatedAt: r.updated_at }));
}
function getRecord(collection, id) {
  const r = db.prepare('SELECT id,data,created_at,updated_at FROM records WHERE collection=? AND id=?').get(collection, id);
  return r ? { id: r.id, ...JSON.parse(r.data), _createdAt: r.created_at, _updatedAt: r.updated_at } : null;
}
function nextNumber(key) {
  const row = db.prepare('SELECT value FROM counters WHERE key=?').get(key);
  const v = (row ? row.value : 0) + 1;
  db.prepare('INSERT INTO counters(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, v);
  return v;
}
function insertRecord(collection, data) {
  const id = uid(); const t = now();
  const clean = { ...data }; delete clean.id; delete clean._createdAt; delete clean._updatedAt;
  if (collection === 'orders' && !clean.numero) clean.numero = nextNumber('os');
  if (collection === 'rescues' && !clean.numero) clean.numero = nextNumber('socorro');
  if (collection === 'quotes' && !clean.numero) clean.numero = nextNumber('orcamento');
  db.prepare('INSERT INTO records(id,collection,data,created_at,updated_at) VALUES(?,?,?,?,?)')
    .run(id, collection, JSON.stringify(clean), t, t);
  audit('create:' + collection, id);
  return getRecord(collection, id);
}
function updateRecord(collection, id, data) {
  const cur = getRecord(collection, id);
  if (!cur) return null;
  const clean = { ...data }; delete clean.id; delete clean._createdAt; delete clean._updatedAt;
  db.prepare('UPDATE records SET data=?, updated_at=? WHERE collection=? AND id=?')
    .run(JSON.stringify(clean), now(), collection, id);
  audit('update:' + collection, id);
  return getRecord(collection, id);
}

/* ---------- dashboard / cálculos ---------- */
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
function inPeriod(dateStr, from, to) {
  if (!dateStr) return false;
  const d = String(dateStr).slice(0, 10);
  return (!from || d >= from) && (!to || d <= to);
}
function dashboard(from, to) {
  const tx = listRecords('transactions');
  const orders = listRecords('orders');
  const rescues = listRecords('rescues');
  const quotes = listRecords('quotes');
  const clients = listRecords('clients');
  const appointments = listRecords('appointments');
  const trips = listRecords('trips');
  const paid = (t) => num(t.valorPago != null ? t.valorPago : (t.status === 'pago' ? t.valor : 0));
  const receitas = tx.filter(t => t.tipo === 'receita');
  const despesas = tx.filter(t => t.tipo === 'despesa');
  const sumPaid = (arr, f, t2) => arr.filter(x => inPeriod(x.dataPagamento || x.data, f, t2)).reduce((s, x) => s + paid(x), 0);
  const today = new Date(); const iso = (d) => d.toISOString().slice(0, 10);
  const startWeek = new Date(today); startWeek.setDate(today.getDate() - today.getDay());
  const receitaDia = sumPaid(receitas, iso(today), iso(today));
  const receitaSemana = sumPaid(receitas, iso(startWeek), iso(today));
  const receitaMes = sumPaid(receitas, iso(today).slice(0, 8) + '01', iso(today));
  const receitaAno = sumPaid(receitas, today.getFullYear() + '-01-01', iso(today));
  const recPeriodo = sumPaid(receitas, from, to);
  const despPeriodo = sumPaid(despesas, from, to);
  const custosDiretos = orders.filter(o => o.status === 'concluida' && inPeriod(o.dataConclusao || o.dataAbertura, from, to))
    .reduce((s, o) => s + num(o.custoTotal), 0);
  const lucroBruto = recPeriodo - custosDiretos;
  const resultadoLiquido = recPeriodo - despPeriodo;
  const margem = recPeriodo > 0 ? (resultadoLiquido / recPeriodo) * 100 : 0;
  const saldo = receitas.reduce((s, t) => s + paid(t), 0) - despesas.reduce((s, t) => s + paid(t), 0);
  const aReceber = receitas.filter(t => t.status !== 'pago' && t.status !== 'cancelado')
    .reduce((s, t) => s + Math.max(0, num(t.valor) - paid(t)), 0);
  const aPagar = despesas.filter(t => t.status !== 'pago' && t.status !== 'cancelado')
    .reduce((s, t) => s + Math.max(0, num(t.valor) - paid(t)), 0);
  const concluidas = orders.filter(o => o.status === 'concluida' && inPeriod(o.dataConclusao || o.dataAbertura, from, to));
  const ticketMedio = concluidas.length ? concluidas.reduce((s, o) => s + num(o.total), 0) / concluidas.length : 0;
  const quotesPeriodo = quotes.filter(q => inPeriod(q.data || q._createdAt, from, to));
  const aprovados = quotesPeriodo.filter(q => ['aprovado','convertido'].includes(q.status)).length;
  const conversao = quotesPeriodo.length ? (aprovados / quotesPeriodo.length) * 100 : 0;
  const km = trips.filter(t => inPeriod(t.data, from, to)).reduce((s, t) => s + num(t.distancia), 0);
  const combustivel = trips.filter(t => inPeriod(t.data, from, to)).reduce((s, t) => s + num(t.custoCombustivel), 0)
    + despesas.filter(t => /combust/i.test(t.categoria || '') && inPeriod(t.dataPagamento || t.data, from, to)).reduce((s, t) => s + paid(t), 0);
  // séries mensais (últimos 12 meses)
  const meses = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const key = d.toISOString().slice(0, 7);
    meses.push({ mes: key,
      receitas: receitas.filter(t => String(t.dataPagamento || t.data || '').startsWith(key)).reduce((s, t) => s + paid(t), 0),
      despesas: despesas.filter(t => String(t.dataPagamento || t.data || '').startsWith(key)).reduce((s, t) => s + paid(t), 0),
      servicos: orders.filter(o => o.status === 'concluida' && String(o.dataConclusao || '').startsWith(key)).length });
  }
  const groupSum = (arr, keyFn, valFn) => {
    const m = {};
    for (const x of arr) { const k = keyFn(x) || 'Outros'; m[k] = (m[k] || 0) + valFn(x); }
    return Object.entries(m).map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
  };
  return {
    receitaDia, receitaSemana, receitaMes, receitaAno, recPeriodo, despPeriodo,
    custosDiretos, lucroBruto, resultadoLiquido, margem, saldo, aReceber, aPagar, ticketMedio,
    servicosRealizados: concluidas.length,
    socorrosRealizados: rescues.filter(r => r.status === 'concluido' && inPeriod(r.concluidoEm || r.data, from, to)).length,
    domicilio: concluidas.filter(o => o.tipoAtendimento === 'domicilio').length,
    agendados: appointments.filter(a => ['confirmado','pendente'].includes(a.status)).length,
    emAndamento: orders.filter(o => o.status === 'em_andamento').length
      + rescues.filter(r => !['concluido','cancelado'].includes(r.status)).length,
    pendentes: orders.filter(o => o.status === 'aberta').length,
    orcamentosAguardando: quotes.filter(q => ['enviado','aguardando'].includes(q.status)).length,
    clientesNovos: clients.filter(c => inPeriod(c.dataCadastro || c._createdAt, from, to)).length,
    clientesTotal: clients.length,
    conversao, km, combustivel, meses,
    faturamentoCategoria: groupSum(receitas.filter(t => inPeriod(t.dataPagamento || t.data, from, to)), t => t.categoria, paid),
    despesasCategoria: groupSum(despesas.filter(t => inPeriod(t.dataPagamento || t.data, from, to)), t => t.categoria, paid),
    formasPagamento: groupSum(receitas.filter(t => inPeriod(t.dataPagamento || t.data, from, to)), t => t.formaPagamento, paid),
    socorroVsDomicilio: [
      { nome: 'Socorros', valor: rescues.filter(r => r.status === 'concluido' && inPeriod(r.concluidoEm || r.data, from, to)).length },
      { nome: 'Domicílio', valor: concluidas.filter(o => o.tipoAtendimento === 'domicilio').length }],
    servicosLucrativos: concluidas.map(o => ({ nome: 'OS #' + (o.numero || ''), valor: num(o.total) - num(o.custoTotal) }))
      .sort((a, b) => b.valor - a.valor).slice(0, 8),
    regioes: groupSum(concluidas, o => o.cidade, o => num(o.total)).slice(0, 8)
  };
}
function notifications() {
  const out = []; const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  for (const a of listRecords('appointments')) {
    if (['confirmado','pendente'].includes(a.status) && a.data >= today && a.data <= soon)
      out.push({ tipo: 'agenda', texto: `Atendimento ${a.data} ${a.horario || ''} — ${a.clienteNome || ''}`, ref: 'agenda' });
    if (['confirmado','pendente'].includes(a.status) && a.data < today)
      out.push({ tipo: 'atraso', texto: `Atendimento atrasado (${a.data}) — ${a.clienteNome || ''}`, ref: 'agenda' });
  }
  for (const t of listRecords('transactions')) {
    if (t.status !== 'pago' && t.status !== 'cancelado' && t.dataVencimento) {
      if (t.dataVencimento < today)
        out.push({ tipo: t.tipo === 'receita' ? 'receber' : 'pagar',
          texto: `${t.tipo === 'receita' ? 'Recebimento' : 'Conta'} vencido(a): ${t.descricao || ''} (${t.dataVencimento})`,
          ref: t.tipo === 'receita' ? 'receber' : 'pagar' });
      else if (t.dataVencimento <= soon)
        out.push({ tipo: t.tipo === 'receita' ? 'receber' : 'pagar',
          texto: `${t.tipo === 'receita' ? 'Recebimento' : 'Conta'} vence ${t.dataVencimento}: ${t.descricao || ''}`,
          ref: t.tipo === 'receita' ? 'receber' : 'pagar' });
    }
  }
  for (const s of listRecords('stock'))
    if (num(s.estoqueMinimo) > 0 && num(s.quantidade) <= num(s.estoqueMinimo))
      out.push({ tipo: 'estoque', texto: `Estoque baixo: ${s.nome} (${num(s.quantidade)} un.)`, ref: 'estoque' });
  for (const q of listRecords('quotes'))
    if (['enviado','aguardando'].includes(q.status))
      out.push({ tipo: 'orcamento', texto: `Orçamento #${q.numero || ''} aguardando resposta — ${q.clienteNome || ''}`, ref: 'orcamentos' });
  for (const t of listRecords('tasks'))
    if (t.status !== 'concluida' && t.prazo && t.prazo <= soon)
      out.push({ tipo: 'tarefa', texto: `Tarefa ${t.prazo < today ? 'atrasada' : 'próxima'}: ${t.titulo}`, ref: 'tarefas' });
  return out;
}

/* ---------- rotas ---------- */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (!p.startsWith('/api/')) return serveStatic(req, res, p);

    if (p === '/api/login' && req.method === 'POST') {
      const { password } = await readBody(req);
      const ok = typeof password === 'string' && password.length === ADMIN_PASSWORD.length &&
        crypto.timingSafeEqual(Buffer.from(password), Buffer.from(ADMIN_PASSWORD));
      if (!ok) return sendJson(res, 401, { error: 'Senha incorreta' });
      const token = sign({ role: 'admin', exp: Date.now() + 30 * 864e5 });
      res.setHeader('Set-Cookie',
        `g053=${token}; HttpOnly; Path=/; Max-Age=${30 * 86400}; SameSite=Lax` +
        (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''));
      audit('login', '');
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/logout' && req.method === 'POST') {
      res.setHeader('Set-Cookie', 'g053=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/me') return sendJson(res, 200, { authed: isAuthed(req) });
    if (!isAuthed(req)) return sendJson(res, 401, { error: 'Não autenticado' });

    if (p === '/api/settings' && req.method === 'GET') return sendJson(res, 200, getSettings());
    if (p === '/api/settings' && req.method === 'PUT') {
      const body = await readBody(req);
      const merged = { ...getSettings(), ...body };
      db.prepare("INSERT INTO settings(key,value) VALUES('app',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .run(JSON.stringify(merged));
      audit('settings', '');
      return sendJson(res, 200, merged);
    }
    if (p === '/api/dashboard') {
      return sendJson(res, 200, dashboard(url.searchParams.get('from') || '', url.searchParams.get('to') || ''));
    }
    if (p === '/api/notifications') return sendJson(res, 200, notifications());
    if (p === '/api/search') {
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const results = [];
      if (q.length >= 2) for (const col of COLLECTIONS)
        for (const r of listRecords(col))
          if (JSON.stringify(r).toLowerCase().includes(q))
            results.push({ collection: col, id: r.id, record: r });
      return sendJson(res, 200, results.slice(0, 60));
    }
    if (p === '/api/backup' && req.method === 'GET') {
      const data = { app: 'gestao-053', exportedAt: now(), settings: getSettings(), collections: {} };
      for (const col of COLLECTIONS) data.collections[col] = listRecords(col);
      audit('backup', '');
      return sendJson(res, 200, data);
    }
    if (p === '/api/import' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body || body.app !== 'gestao-053' || !body.collections)
        return sendJson(res, 400, { error: 'Arquivo de backup inválido' });
      db.exec('BEGIN');
      try {
        for (const col of COLLECTIONS) {
          db.prepare('DELETE FROM records WHERE collection=?').run(col);
          for (const r of body.collections[col] || []) {
            const clean = { ...r }; const id = clean.id || uid();
            delete clean.id; delete clean._createdAt; delete clean._updatedAt;
            db.prepare('INSERT INTO records(id,collection,data,created_at,updated_at) VALUES(?,?,?,?,?)')
              .run(id, col, JSON.stringify(clean), r._createdAt || now(), r._updatedAt || now());
          }
        }
        if (body.settings)
          db.prepare("INSERT INTO settings(key,value) VALUES('app',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
            .run(JSON.stringify(body.settings));
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      audit('import', '');
      return sendJson(res, 200, { ok: true });
    }

    const m = p.match(/^\/api\/([a-z]+)(?:\/([\w-]+))?$/);
    if (m && COLLECTIONS.includes(m[1])) {
      const [, col, id] = m;
      if (req.method === 'GET' && !id) return sendJson(res, 200, listRecords(col));
      if (req.method === 'GET' && id) {
        const r = getRecord(col, id);
        return r ? sendJson(res, 200, r) : sendJson(res, 404, { error: 'Não encontrado' });
      }
      if (req.method === 'POST' && !id) return sendJson(res, 201, insertRecord(col, await readBody(req)));
      if (req.method === 'PUT' && id) {
        const r = updateRecord(col, id, await readBody(req));
        return r ? sendJson(res, 200, r) : sendJson(res, 404, { error: 'Não encontrado' });
      }
      if (req.method === 'DELETE' && id) {
        const info = db.prepare('DELETE FROM records WHERE collection=? AND id=?').run(col, id);
        audit('delete:' + col, id);
        return sendJson(res, 200, { ok: info.changes > 0 });
      }
    }
    return sendJson(res, 404, { error: 'Rota não encontrada' });
  } catch (e) {
    console.error(e);
    return sendJson(res, 500, { error: String(e.message || e) });
  }
});
server.listen(PORT, () => console.log(`Gestão 053 rodando na porta ${PORT}`));

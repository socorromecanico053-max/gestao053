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
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update('gestao053:' + ADMIN_PASSWORD).digest('hex');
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

const COLLECTIONS = ['clients','vehicles','appointments','rescues','orders','quotes','contracts',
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
function isAuthed(req) { const h=req.headers.authorization||''; const t=h.startsWith('Bearer ')?h.slice(7):parseCookies(req).g053; return !!verify(t); }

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
    'Cache-Control': (rel === 'index.html' || rel === 'app.js' || rel === 'styles.css') ? 'no-cache' : 'public, max-age=86400' });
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
  if (collection === 'contracts') {
    if (!clean.numero) clean.numero = nextNumber('contrato');
    // token público longo e imprevisível; nunca aceita token/assinatura vindos do cliente da API
    clean.token = crypto.randomBytes(32).toString('base64url');
    if (!['rascunho','enviado','cancelado'].includes(clean.status)) clean.status = 'rascunho';
    delete clean.assinadoEm; delete clean.assinanteNome; delete clean.assinanteDocumento;
    delete clean.assinaturaImagem; delete clean.assinaturaIp; delete clean.assinaturaUserAgent;
    delete clean.aceite;
  }
  db.prepare('INSERT INTO records(id,collection,data,created_at,updated_at) VALUES(?,?,?,?,?)')
    .run(id, collection, JSON.stringify(clean), t, t);
  audit('create:' + collection, id);
  return getRecord(collection, id);
}
function updateRecord(collection, id, data) {
  const cur = getRecord(collection, id);
  if (!cur) return null;
  const clean = { ...data }; delete clean.id; delete clean._createdAt; delete clean._updatedAt;
  if (collection === 'contracts') {
    // número, token e dados da assinatura são imutáveis pela API do painel
    clean.numero = cur.numero; clean.token = cur.token;
    for (const k of ['assinadoEm','assinanteNome','assinanteDocumento','assinaturaImagem',
                     'assinaturaIp','assinaturaUserAgent','aceite'])
      if (cur[k] !== undefined) clean[k] = cur[k]; else delete clean[k];
    if (cur.status === 'assinado') clean.status = 'assinado';
    else if (!['rascunho','enviado','cancelado'].includes(clean.status)) clean.status = cur.status || 'rascunho';
  }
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
  for (const c of listRecords('contracts'))
    if (c.status === 'enviado')
      out.push({ tipo: 'contrato', texto: `Contrato #${c.numero || ''} aguardando assinatura — ${c.clienteNome || ''}`, ref: 'contratos' });
  return out;
}

/* ---------- contratos: página pública de assinatura ---------- */
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g,
  c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const moneyBR = (v) => num(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const TIPO_CONTRATO = { conserto:'conserto', socorro:'socorro mecânico', manutencao:'manutenção',
  diagnostico:'diagnóstico', outro:'serviço automotivo' };
function findContractByToken(token) {
  if (!token || !/^[A-Za-z0-9_-]{32,}$/.test(token)) return null;
  for (const r of listRecords('contracts')) {
    if (r.token && r.token.length === token.length &&
        crypto.timingSafeEqual(Buffer.from(r.token), Buffer.from(token))) return r;
  }
  return null;
}
function contractVehicle(c) {
  return [c.veiculoMarca, c.veiculoModelo, c.veiculoPlaca ? 'placa ' + c.veiculoPlaca : '']
    .filter(Boolean).join(' ') || c.veiculoNome || 'veículo informado';
}
function contractClauses(c, s) {
  const tipo = TIPO_CONTRATO[c.tipo] || 'serviço automotivo';
  const linhas = [
    `1. OBJETO — A ${s.empresa} prestará ao(à) cliente ${c.clienteNome || ''} o serviço de ${tipo} no veículo ${contractVehicle(c)}, conforme a descrição abaixo.`,
    `2. DESCRIÇÃO DO SERVIÇO — ${c.descricao || 'Conforme combinado entre as partes.'}`,
    `3. VALOR E PAGAMENTO — O valor total é de ${moneyBR(c.valor)}${c.formaPagamento ? ', forma de pagamento: ' + c.formaPagamento : ''}.`,
    c.prazo ? `4. PRAZO — ${c.prazo}.` : null,
    c.garantia ? `5. GARANTIA — ${c.garantia}.` : null,
    '6. ATENDIMENTO — O serviço é prestado de forma móvel (socorro 24 horas e/ou mecânica a domicílio), nas cidades atendidas: ' + s.cidades + '.',
    c.clausulas ? '7. CONDIÇÕES ADICIONAIS — ' + c.clausulas : null,
    c.observacoes ? 'OBSERVAÇÕES — ' + c.observacoes : null,
    'Ao assinar digitalmente abaixo, o(a) cliente declara que leu, entendeu e concorda com este contrato, autorizando a execução do serviço descrito.'
  ].filter(Boolean);
  return linhas;
}
function sendHtml(res, status, html) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'" });
  res.end(html);
}
function contractPage(c, { justSigned = false } = {}) {
  const s = getSettings();
  const assinado = c.status === 'assinado';
  const cancelado = c.status === 'cancelado';
  const tipo = TIPO_CONTRATO[c.tipo] || 'serviço automotivo';
  const dataAssinatura = c.assinadoEm ? new Date(c.assinadoEm).toLocaleString('pt-BR') : '';
  const assinaturaBloco = assinado ? `
    <div class="signed-box">
      <h2>✅ Contrato assinado digitalmente</h2>
      <p><strong>Assinante:</strong> ${escHtml(c.assinanteNome || '')}
      ${c.assinanteDocumento ? '· CPF/CNPJ: ' + escHtml(c.assinanteDocumento) : ''}<br>
      <strong>Data e hora:</strong> ${escHtml(dataAssinatura)}</p>
      ${c.assinaturaImagem ? `<div class="sig-view"><img alt="Assinatura do cliente" src="${c.assinaturaImagem}"></div>` : ''}
      <p class="muted">Assinatura registrada eletronicamente com aceite do contrato.</p>
    </div>` : cancelado ? `
    <div class="signed-box"><h2>🚫 Contrato cancelado</h2>
      <p>Este contrato foi cancelado e não pode ser assinado. Fale com a empresa pelo WhatsApp ${escHtml(s.whatsapp)}.</p></div>` : `
    <form id="signForm" class="sign-box">
      <h2>✍️ Assine aqui</h2>
      <label>Nome completo *</label>
      <input id="nome" required autocomplete="name" placeholder="Seu nome completo">
      <label>CPF ou CNPJ (opcional)</label>
      <input id="documento" inputmode="numeric" placeholder="000.000.000-00">
      <label>Desenhe sua assinatura *</label>
      <canvas id="pad"></canvas>
      <button type="button" id="clear" class="btn btn-ghost">Limpar assinatura</button>
      <label class="check"><input type="checkbox" id="aceite" required>
        Li e concordo com este contrato e autorizo o serviço.</label>
      <div id="erro" class="erro"></div>
      <button class="btn btn-primary btn-block" id="btnSign">Assinar contrato</button>
    </form>`;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<title>Contrato nº ${escHtml(c.numero)} — ${escHtml(s.empresa)}</title>
<link rel="icon" href="/logo.png"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#0b0b0d;color:#f5f5f7;
  background-image:radial-gradient(900px 500px at 50% -10%,rgba(255,122,0,.28),transparent)}
.wrap{max-width:820px;margin:0 auto;padding:22px 16px 44px}
.head{text-align:center;margin-bottom:18px}.head img{width:120px;height:120px;object-fit:contain}
.head h1{font-size:1.5rem;letter-spacing:.5px}.head h1 span{color:#ff7a00}
.head p{color:#a7a7b3;margin-top:4px}
.card{background:#1a1a20;border:1px solid #2c2c36;border-radius:16px;padding:24px;box-shadow:0 10px 30px rgba(0,0,0,.45)}
.card h2{font-size:1.15rem;margin-bottom:12px}
.meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin:14px 0}
.meta div{background:#21212a;border:1px solid #2c2c36;border-radius:10px;padding:10px 12px}
.meta small{color:#a7a7b3;display:block}.meta strong{font-size:1rem}
.clauses p{margin:12px 0;line-height:1.65;white-space:pre-wrap}
.total{font-size:1.3rem;font-weight:800;color:#ffa53d;margin:16px 0}
label{display:block;color:#a7a7b3;font-size:.88rem;margin:14px 0 5px}
input{width:100%;background:#21212a;border:1px solid #2c2c36;color:#f5f5f7;border-radius:10px;padding:12px;font:inherit}
input:focus{outline:2px solid #ff7a00;border-color:transparent}
#pad{width:100%;height:190px;background:#fff;border-radius:12px;touch-action:none;cursor:crosshair}
.btn{border:1px solid #2c2c36;background:#21212a;color:#f5f5f7;border-radius:10px;padding:11px 18px;
  font:inherit;font-weight:700;cursor:pointer;margin-top:10px}
.btn-primary{background:linear-gradient(135deg,#ff7a00,#ff5500);border:none;color:#fff;
  box-shadow:0 6px 18px rgba(255,122,0,.35)}
.btn-block{width:100%;padding:15px;font-size:1.05rem}
.check{display:flex;gap:10px;align-items:flex-start;color:#f5f5f7;font-size:.95rem}
.check input{width:auto;margin-top:3px}
.erro{color:#ef4444;min-height:1.2em;margin-top:8px}
.sign-box,.signed-box{margin-top:22px;border-top:1px solid #2c2c36;padding-top:18px}
.sig-view{background:#fff;border-radius:12px;padding:10px;margin:14px 0;text-align:center}
.sig-view img{max-width:100%;max-height:190px}
.muted{color:#a7a7b3;font-size:.88rem;margin-top:8px}
.banner{background:rgba(34,197,94,.15);border:1px solid rgba(34,197,94,.5);color:#4ade80;
  border-radius:12px;padding:14px;margin-bottom:16px;font-weight:700;text-align:center}
.foot{text-align:center;color:#a7a7b3;margin-top:18px;font-size:.88rem}
@media print{body{background:#fff;color:#111}.card{box-shadow:none;border:none}
  .sign-box .btn,.no-print{display:none!important}.meta div{background:#f3f3f3}
  .clauses p,.meta strong{color:#111}.head p,.meta small{color:#555}}
</style></head><body><div class="wrap">
  <div class="head"><img src="/logo.png" alt="Logo">
    <h1>${escHtml(s.empresa)}</h1>
    <p>Socorro mecânico 24 horas · Mecânica a domicílio<br>
    WhatsApp ${escHtml(s.whatsapp)} · ${escHtml(s.cidades)}</p></div>
  ${justSigned ? '<div class="banner">🎉 Contrato assinado com sucesso! Obrigado pela confiança.</div>' : ''}
  <div class="card">
    <h2>📝 Contrato de ${escHtml(tipo)} nº ${escHtml(c.numero)}</h2>
    <div class="meta">
      <div><small>Cliente</small><strong>${escHtml(c.clienteNome || '—')}</strong></div>
      <div><small>Veículo</small><strong>${escHtml(contractVehicle(c))}</strong></div>
      <div><small>Serviço</small><strong>${escHtml(tipo)}</strong></div>
      <div><small>Valor</small><strong>${moneyBR(c.valor)}</strong></div>
      ${c.formaPagamento ? `<div><small>Pagamento</small><strong>${escHtml(c.formaPagamento)}</strong></div>` : ''}
      ${c.prazo ? `<div><small>Prazo</small><strong>${escHtml(c.prazo)}</strong></div>` : ''}
      ${c.garantia ? `<div><small>Garantia</small><strong>${escHtml(c.garantia)}</strong></div>` : ''}
    </div>
    <div class="clauses">${contractClauses(c, s).map(l => `<p>${escHtml(l)}</p>`).join('')}</div>
    <p class="total">TOTAL: ${moneyBR(c.valor)}</p>
    ${assinaturaBloco}
    <button class="btn no-print" onclick="window.print()">🖨 Baixar / imprimir contrato</button>
  </div>
  <p class="foot">${escHtml(s.empresa)} · WhatsApp ${escHtml(s.whatsapp)} · ${escHtml(s.instagram || '')}<br>
  Documento interno da empresa — não é nota fiscal.</p>
</div>
${assinado || cancelado ? '' : `<script>
(function(){
  var canvas=document.getElementById('pad'), ctx=canvas.getContext('2d'), drawing=false, drawn=false, last=null;
  function resize(){
    var r=canvas.getBoundingClientRect(), dpr=window.devicePixelRatio||1;
    var img=drawn?canvas.toDataURL():null;
    canvas.width=r.width*dpr; canvas.height=190*dpr;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.fillStyle='#fff'; ctx.fillRect(0,0,r.width,190);
    ctx.strokeStyle='#111'; ctx.lineWidth=2.4; ctx.lineCap='round'; ctx.lineJoin='round';
    if(img){ var i=new Image(); i.onload=function(){ctx.drawImage(i,0,0,r.width,190);}; i.src=img; }
  }
  resize(); window.addEventListener('resize',resize);
  function pos(e){ var r=canvas.getBoundingClientRect(); return {x:e.clientX-r.left,y:e.clientY-r.top}; }
  canvas.addEventListener('pointerdown',function(e){ drawing=true; last=pos(e);
    canvas.setPointerCapture(e.pointerId); e.preventDefault(); });
  canvas.addEventListener('pointermove',function(e){ if(!drawing) return; var p=pos(e);
    ctx.beginPath(); ctx.moveTo(last.x,last.y); ctx.lineTo(p.x,p.y); ctx.stroke();
    last=p; drawn=true; e.preventDefault(); });
  ['pointerup','pointercancel'].forEach(function(ev){
    canvas.addEventListener(ev,function(){ drawing=false; }); });
  document.getElementById('clear').onclick=function(){ drawn=false; resize(); };
  document.getElementById('signForm').onsubmit=async function(e){
    e.preventDefault();
    var erro=document.getElementById('erro'), btn=document.getElementById('btnSign');
    var nome=document.getElementById('nome').value.trim();
    if(nome.length<3){ erro.textContent='Informe seu nome completo.'; return; }
    if(!drawn){ erro.textContent='Desenhe sua assinatura no quadro branco.'; return; }
    if(!document.getElementById('aceite').checked){
      erro.textContent='Marque que leu e concorda com o contrato.'; return; }
    btn.disabled=true; btn.textContent='Assinando...'; erro.textContent='';
    try{
      var r=await fetch(location.pathname+'/assinar',{method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({nome:nome,
          documento:document.getElementById('documento').value.trim(),
          assinatura:canvas.toDataURL('image/png'), aceite:true})});
      var data=await r.json().catch(function(){return {};});
      if(!r.ok) throw new Error(data.error||'Erro ao assinar');
      location.href=location.pathname+'?assinado=1';
    }catch(err){ erro.textContent=err.message; btn.disabled=false; btn.textContent='Assinar contrato'; }
  };
})();
</script>`}
${'<'}/body></html>`;
}
function contractNotFoundPage() {
  const s = getSettings();
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Contrato não encontrado</title>
<style>body{font-family:system-ui,sans-serif;background:#0b0b0d;color:#f5f5f7;display:flex;
min-height:100dvh;align-items:center;justify-content:center;padding:20px;text-align:center}
img{width:110px;height:110px;object-fit:contain}a{color:#ffa53d}</style></head>
<body><div><img src="/logo.png" alt="Logo"><h1>Contrato não encontrado</h1>
<p>Este link não é válido ou expirou. Fale com a ${escHtml(s.empresa)} pelo WhatsApp
<a href="https://wa.me/55${String(s.whatsapp).replace(/\D/g,'')}">${escHtml(s.whatsapp)}</a>.</p>
</div></body></html>`;
}

/* ---------- rotas ---------- */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    // página pública do contrato (sem login, só com o token do link)
    const cm = p.match(/^\/contrato\/([A-Za-z0-9_-]+)(\/assinar)?$/);
    if (cm) {
      const contrato = findContractByToken(cm[1]);
      if (req.method === 'GET' && !cm[2]) {
        if (!contrato) return sendHtml(res, 404, contractNotFoundPage());
        return sendHtml(res, 200, contractPage(contrato,
          { justSigned: url.searchParams.get('assinado') === '1' && contrato.status === 'assinado' }));
      }
      if (req.method === 'POST' && cm[2]) {
        if (!contrato) return sendJson(res, 404, { error: 'Contrato não encontrado' });
        if (contrato.status === 'assinado')
          return sendJson(res, 409, { error: 'Este contrato já foi assinado' });
        if (contrato.status === 'cancelado')
          return sendJson(res, 409, { error: 'Este contrato foi cancelado' });
        const body = await readBody(req);
        const nome = String(body.nome || '').trim();
        const assinatura = String(body.assinatura || '');
        if (nome.length < 3) return sendJson(res, 400, { error: 'Informe o nome completo' });
        if (body.aceite !== true)
          return sendJson(res, 400, { error: 'É preciso concordar com o contrato' });
        if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(assinatura) ||
            assinatura.length > 2 * 1024 * 1024)
          return sendJson(res, 400, { error: 'Assinatura inválida — desenhe novamente' });
        const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')
          .split(',')[0].trim();
        const updated = { ...contrato, status: 'assinado', assinadoEm: now(),
          assinanteNome: nome,
          assinanteDocumento: String(body.documento || '').trim().slice(0, 30),
          assinaturaImagem: assinatura, assinaturaIp: ip,
          assinaturaUserAgent: String(req.headers['user-agent'] || '').slice(0, 300),
          aceite: true };
        delete updated.id; delete updated._createdAt; delete updated._updatedAt;
        db.prepare('UPDATE records SET data=?, updated_at=? WHERE collection=? AND id=?')
          .run(JSON.stringify(updated), now(), 'contracts', contrato.id);
        audit('contract:signed', contrato.id);
        return sendJson(res, 200, { ok: true, numero: contrato.numero, assinadoEm: updated.assinadoEm });
      }
      return sendJson(res, 405, { error: 'Método não permitido' });
    }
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
      return sendJson(res, 200, { ok: true, token });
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

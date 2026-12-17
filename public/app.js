'use strict';
/* GESTÃO 053 — SPA */
const $ = (s, el=document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const money = (v) => num(v).toLocaleString('pt-BR', { style:'currency', currency:'BRL' });
const todayISO = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
const fmtDate = (d) => d ? String(d).slice(0,10).split('-').reverse().join('/') : '—';
const fmtDateTime = (d) => d ? new Date(d).toLocaleString('pt-BR') : '—';
const digits = (v) => String(v||'').replace(/\D/g,'');

let settings = {};
let cache = {};           // coleção -> registros
let currentView = 'dashboard';

async function api(path, opts={}) {
  const r = await fetch(path, { headers:{'Content-Type':'application/json', ...(localStorage.getItem('g053token')?{Authorization:'Bearer '+localStorage.getItem('g053token')}:{})}, ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (r.status === 401) { showLogin(); throw new Error('Sessão expirada'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Erro ' + r.status);
  return data;
}
const load = async (col) => { cache[col] = await api('/api/' + col); return cache[col]; };
const loadAll = async (cols) => { await Promise.all(cols.map(load)); };
const create = async (col, data) => { const r = await api('/api/'+col, {method:'POST', body:data}); cache[col]=null; return r; };
const update = async (col, id, data) => { const r = await api('/api/'+col+'/'+id, {method:'PUT', body:data}); cache[col]=null; return r; };
const remove = async (col, id) => { await api('/api/'+col+'/'+id, {method:'DELETE'}); cache[col]=null; };
const getCol = async (col) => cache[col] || load(col);

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), 3200);
}
function openModal(title, html) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = html;
  $('#modal').classList.remove('hidden');
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modalBody').innerHTML=''; }
$('#modalClose').onclick = closeModal;
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

/* ---------- definições de módulos (CRUD genérico) ---------- */
const F = {
  text:(name,label,extra={})=>({name,label,type:'text',...extra}),
  num:(name,label,extra={})=>({name,label,type:'number',step:'0.01',...extra}),
  int:(name,label,extra={})=>({name,label,type:'number',step:'1',...extra}),
  date:(name,label,extra={})=>({name,label,type:'date',...extra}),
  time:(name,label,extra={})=>({name,label,type:'time',...extra}),
  area:(name,label,extra={})=>({name,label,type:'textarea',full:true,...extra}),
  sel:(name,label,options,extra={})=>({name,label,type:'select',options,...extra}),
  client:()=>({name:'clienteId',label:'Cliente',type:'ref',ref:'clients',refLabel:r=>r.nome}),
  vehicle:()=>({name:'veiculoId',label:'Veículo',type:'ref',ref:'vehicles',refLabel:r=>[r.marca,r.modelo,r.placa].filter(Boolean).join(' ')}),
};
const STATUS_PILL = {
  concluida:'green', concluido:'green', pago:'green', aprovado:'green', confirmado:'green', ativa:'green', assinado:'green',
  cancelada:'red', cancelado:'red', reprovado:'red', vencido:'red',
  pendente:'yellow', aguardando:'yellow', enviado:'yellow', parcial:'yellow', aberta:'yellow',
  em_andamento:'orange', em_atendimento:'orange', em_deslocamento:'orange', no_local:'orange',
  recebido:'blue', elaboracao:'blue', convertido:'blue', expirado:'red', inativo:'red', rascunho:'blue'
};
const pill = (s) => `<span class="pill ${STATUS_PILL[s]||''}">${esc(String(s||'—').replace(/_/g,' '))}</span>`;

const MODULES = {
  clientes: { title:'Clientes', icon:'👥', col:'clients', search:['nome','telefone','whatsapp','cidade','documento'],
    columns:[['nome','Nome'],['whatsapp','WhatsApp'],['cidade','Cidade'],['origem','Origem'],['dataCadastro','Cadastro',r=>fmtDate(r.dataCadastro)]],
    fields:[F.text('nome','Nome completo',{required:true}),F.text('documento','CPF/CNPJ'),
      F.text('telefone','Telefone'),F.text('whatsapp','WhatsApp'),F.text('email','E-mail'),
      F.text('endereco','Endereço'),F.text('cidade','Cidade'),F.date('dataCadastro','Data de cadastro'),
      F.sel('origem','Origem',['Instagram','Google','Indicação','WhatsApp','Site','Outro']),
      F.sel('situacao','Situação',['ativo','recorrente','inativo']),F.area('observacoes','Observações')],
    defaults:()=>({dataCadastro:todayISO(),situacao:'ativo'}),
    rowActions:(r)=>`<button class="btn btn-sm" data-act="ficha" data-id="${r.id}">Ficha</button>
      ${r.whatsapp?`<a class="btn btn-sm" target="_blank" href="https://wa.me/55${digits(r.whatsapp)}">WhatsApp</a>`:''}` },
  veiculos: { title:'Veículos', icon:'🚗', col:'vehicles', search:['marca','modelo','placa'],
    columns:[['placa','Placa'],['veiculo','Veículo',r=>[r.marca,r.modelo,r.ano].filter(Boolean).join(' ')],
      ['clienteNome','Proprietário'],['cor','Cor'],['quilometragem','Km']],
    fields:[F.client(),F.text('marca','Marca'),F.text('modelo','Modelo'),F.text('ano','Ano'),
      F.text('placa','Placa'),F.text('cor','Cor'),F.text('motorizacao','Motorização'),
      F.sel('combustivel','Combustível',['Flex','Gasolina','Etanol','Diesel','GNV','Elétrico','Híbrido']),
      F.int('quilometragem','Quilometragem'),F.area('observacoes','Observações técnicas'),
      F.area('recomendacoes','Recomendações de manutenção futura')],
    rowActions:(r)=>`<button class="btn btn-sm" data-act="historicoVeiculo" data-id="${r.id}">Histórico</button>` },
  fornecedores: { title:'Fornecedores', icon:'🏭', col:'suppliers', search:['nome','empresa','produtos'],
    columns:[['nome','Nome'],['empresa','Empresa'],['whatsapp','WhatsApp'],['produtos','Produtos']],
    fields:[F.text('nome','Nome',{required:true}),F.text('empresa','Empresa'),F.text('telefone','Telefone'),
      F.text('whatsapp','WhatsApp'),F.text('endereco','Endereço'),F.text('produtos','Produtos fornecidos'),
      F.text('condicoes','Condições comerciais'),F.area('observacoes','Observações')],
    rowActions:(r)=>r.whatsapp?`<a class="btn btn-sm" target="_blank" href="https://wa.me/55${digits(r.whatsapp)}">WhatsApp</a>`:'' },
  estoque: { title:'Estoque', icon:'📦', col:'stock', search:['nome','codigo','categoria','marca','aplicacao'],
    columns:[['nome','Peça'],['codigo','Código'],['quantidade','Qtd.'],['estoqueMinimo','Mínimo'],
      ['custoAquisicao','Custo',r=>money(r.custoAquisicao)],['precoVenda','Venda',r=>money(r.precoVenda)],
      ['local','Local'],['alerta','',r=>num(r.estoqueMinimo)>0&&num(r.quantidade)<=num(r.estoqueMinimo)?'<span class="pill red">estoque baixo</span>':'']],
    fields:[F.text('nome','Nome da peça',{required:true}),F.text('codigo','Código'),F.text('categoria','Categoria'),
      F.text('marca','Marca'),F.text('aplicacao','Aplicação automotiva'),F.num('quantidade','Quantidade disponível'),
      F.num('estoqueMinimo','Estoque mínimo'),F.num('custoAquisicao','Custo de aquisição (R$)'),
      F.num('precoVenda','Preço de venda (R$)'),F.text('fornecedor','Fornecedor'),
      F.sel('local','Local de armazenamento',['Casa','Veículo de atendimento','Outro']),
      F.date('dataAquisicao','Data de aquisição'),F.area('observacoes','Observações')],
    extra: async (rows) => `<div class="card" style="margin-bottom:14px"><strong>Valor do estoque (custo):</strong>
      ${money(rows.reduce((s,r)=>s+num(r.quantidade)*num(r.custoAquisicao),0))} ·
      <strong>Valor de venda potencial:</strong> ${money(rows.reduce((s,r)=>s+num(r.quantidade)*num(r.precoVenda),0))}</div>` },
  ferramentas: { title:'Ferramentas', icon:'🧰', col:'tools', search:['nome','categoria'],
    columns:[['nome','Ferramenta'],['categoria','Categoria'],['estado','Estado'],['localizacao','Localização'],
      ['valorAquisicao','Valor',r=>money(r.valorAquisicao)],['proximaManutencao','Manutenção',r=>fmtDate(r.proximaManutencao)]],
    fields:[F.text('nome','Nome',{required:true}),
      F.sel('categoria','Categoria',['Ferramenta','Diagnóstico/Scanner','Macaco','Compressor','Multímetro','Segurança','Outro']),
      F.num('valorAquisicao','Valor de aquisição (R$)'),
      F.sel('estado','Estado de conservação',['Novo','Bom','Regular','Precisa de reparo','Inutilizável']),
      F.text('localizacao','Localização'),F.text('responsavel','Responsável'),
      F.date('proximaManutencao','Próxima manutenção'),F.text('garantia','Garantia'),
      F.area('historicoReparos','Histórico de reparos'),F.area('observacoes','Observações')] },
  catalogo: { title:'Catálogo de Serviços', icon:'🔧', col:'services', search:['nome','categoria'],
    columns:[['nome','Serviço'],['categoria','Categoria'],
      ['valorMaoObra','Mão de obra',r=>r.valorMaoObra==null?'a definir':money(r.valorMaoObra)],
      ['tempoEstimado','Tempo'],['margemDesejada','Margem %']],
    fields:[F.text('nome','Nome do serviço',{required:true}),F.text('categoria','Categoria'),
      F.area('descricao','Descrição'),F.num('valorMaoObra','Valor padrão mão de obra (R$)'),
      F.text('tempoEstimado','Tempo estimado'),F.num('custoEstimado','Custo estimado (R$)'),
      F.num('margemDesejada','Margem desejada (%)'),F.area('observacoes','Observações')],
    extra: async () => `<div class="card" style="margin-bottom:14px"><h3>🧮 Calculadora de preço</h3>
      <div class="form-grid">
        <div><label>Peças (R$)</label><input id="calcPecas" type="number" step="0.01" value="0"></div>
        <div><label>Mão de obra (R$)</label><input id="calcMO" type="number" step="0.01" value="0"></div>
        <div><label>Deslocamento (R$)</label><input id="calcDesl" type="number" step="0.01" value="0"></div>
        <div><label>Materiais/outros (R$)</label><input id="calcOutros" type="number" step="0.01" value="0"></div>
        <div><label>Taxas (%)</label><input id="calcTaxa" type="number" step="0.01" value="0"></div>
        <div><label>Margem desejada (%)</label><input id="calcMargem" type="number" step="0.01" value="0"></div>
      </div><p style="margin-top:12px">Preço sugerido: <strong id="calcResultado" style="color:var(--orange2);font-size:1.2rem">R$ 0,00</strong></p></div>
      <script>document.querySelectorAll('[id^=calc]').forEach(i=>i.oninput=()=>{
        const base=['calcPecas','calcMO','calcDesl','calcOutros'].reduce((s,id)=>s+num(document.getElementById(id).value),0);
        const taxa=num(document.getElementById('calcTaxa').value)/100, margem=num(document.getElementById('calcMargem').value)/100;
        const preco=(base*(1+margem))/(1-taxa||1);
        document.getElementById('calcResultado').textContent=money(preco);});<\/script>` },
  deslocamentos: { title:'Deslocamentos', icon:'🛣️', col:'trips', search:['origem','destino','atendimento'],
    columns:[['data','Data',r=>fmtDate(r.data)],['destino','Destino'],['distancia','Km'],
      ['custoCombustivel','Combustível',r=>money(r.custoCombustivel)],
      ['custoTotal','Custo total',r=>money(r.custoTotal)],['taxaCobrada','Taxa cobrada',r=>money(r.taxaCobrada)]],
    fields:[F.date('data','Data'),F.text('atendimento','Atendimento vinculado (OS/socorro/cliente)'),
      F.text('origem','Origem'),F.text('destino','Destino'),F.num('kmInicial','Km inicial'),F.num('kmFinal','Km final'),
      F.num('distancia','Distância percorrida (km)'),F.text('tempo','Tempo de deslocamento'),
      F.num('consumoMedio','Consumo médio (km/l)'),F.num('precoCombustivel','Preço combustível (R$/l)'),
      F.num('pedagios','Pedágios (R$)'),F.num('estacionamento','Estacionamento (R$)'),
      F.num('taxaCobrada','Taxa cobrada do cliente (R$)'),F.area('observacoes','Observações')],
    defaults:()=>({data:todayISO(),consumoMedio:settings.consumoMedio||'',precoCombustivel:settings.precoCombustivel||''}),
    beforeSave:(r)=>{ if(!num(r.distancia)&&num(r.kmFinal)>num(r.kmInicial)) r.distancia=num(r.kmFinal)-num(r.kmInicial);
      r.custoCombustivel = num(r.consumoMedio)>0 ? num(r.distancia)/num(r.consumoMedio)*num(r.precoCombustivel) : 0;
      r.custoKmOperacional = num(r.distancia)*num(settings.custoKm);
      r.custoTotal = r.custoCombustivel + r.custoKmOperacional + num(r.pedagios) + num(r.estacionamento); return r; },
    rowActions:(r)=>r.destino?`<a class="btn btn-sm" target="_blank" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(r.destino)}">Maps</a>
      <a class="btn btn-sm" target="_blank" href="https://waze.com/ul?q=${encodeURIComponent(r.destino)}">Waze</a>`:'' },
  tarefas: { title:'Tarefas', icon:'✅', col:'tasks', search:['titulo','categoria','responsavel'],
    columns:[['titulo','Tarefa'],['categoria','Categoria'],['prazo','Prazo',r=>fmtDate(r.prazo)],
      ['prioridade','Prioridade'],['status','Status',r=>pill(r.status)]],
    fields:[F.text('titulo','Título',{required:true}),F.area('descricao','Descrição'),
      F.text('responsavel','Responsável'),F.date('prazo','Prazo'),
      F.sel('prioridade','Prioridade',['baixa','media','alta','urgente']),
      F.sel('categoria','Categoria',['Comprar peças','Contatar cliente','Orçamento','Cobrança','Ferramentas','Financeiro','Campanhas','Outro']),
      F.sel('status','Status',['pendente','em_andamento','concluida']),
      F.sel('recorrencia','Recorrência',['nenhuma','diaria','semanal','mensal']),
      F.area('checklist','Checklist (um item por linha)'),F.area('observacoes','Observações')],
    defaults:()=>({status:'pendente',prioridade:'media'}) },
  metas: { title:'Metas', icon:'🎯', col:'goals', search:['nome','tipo'],
    columns:[['nome','Meta'],['tipo','Tipo'],['valorAlvo','Alvo'],['periodo','Período'],['prazo','Prazo',r=>fmtDate(r.prazo)]],
    fields:[F.text('nome','Nome da meta',{required:true}),
      F.sel('tipo','Tipo',['faturamento','lucro','servicos','socorros','novos_clientes','reducao_despesas','ticket_medio','reserva','ferramentas','outra']),
      F.num('valorAlvo','Valor alvo'),F.num('valorAtualManual','Valor atual (só p/ metas manuais)'),
      F.sel('periodo','Período',['mensal','trimestral','semestral','anual']),F.date('prazo','Prazo'),
      F.area('observacoes','Observações')] },
};

/* ---------- CRUD genérico ---------- */
async function fieldHTML(f, rec) {
  const v = rec ? rec[f.name] : '';
  if (f.type === 'textarea') return `<div class="full"><label>${f.label}</label><textarea name="${f.name}" rows="3">${esc(v)}</textarea></div>`;
  if (f.type === 'select') return `<div><label>${f.label}</label><select name="${f.name}">
    <option value="">—</option>${f.options.map(o=>`<option ${o===v?'selected':''} value="${esc(o)}">${esc(o.replace(/_/g,' '))}</option>`).join('')}</select></div>`;
  if (f.type === 'ref') {
    const rows = await getCol(f.ref);
    return `<div><label>${f.label}</label><select name="${f.name}"><option value="">—</option>
      ${rows.map(r=>`<option value="${r.id}" ${r.id===v?'selected':''}>${esc(f.refLabel(r))}</option>`).join('')}</select></div>`;
  }
  return `<div><label>${f.label}</label><input name="${f.name}" type="${f.type}" ${f.step?`step="${f.step}"`:''}
    value="${esc(v ?? '')}" ${f.required?'required':''}></div>`;
}
async function openForm(modKey, rec=null, extraHTML='') {
  const mod = MODULES[modKey];
  const base = rec || (mod.defaults ? mod.defaults() : {});
  const fields = await Promise.all(mod.fields.map(f => fieldHTML(f, base)));
  openModal((rec?'Editar ':'Novo(a) ') + mod.title.replace(/s$/,''), `
    <form id="crudForm"><div class="form-grid">${fields.join('')}</div>${extraHTML}
    <div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary">Salvar</button></div></form>`);
  $('#crudForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target); const data = { ...(rec||{}) };
    for (const f of mod.fields) {
      let v = fd.get(f.name);
      if (f.type === 'number') v = v === '' ? null : Number(v);
      data[f.name] = v;
    }
    // denormaliza nomes p/ exibição/busca
    if (data.clienteId) { const c=(await getCol('clients')).find(x=>x.id===data.clienteId); data.clienteNome=c?c.nome:''; }
    if (data.veiculoId) { const v=(await getCol('vehicles')).find(x=>x.id===data.veiculoId);
      data.veiculoNome=v?[v.marca,v.modelo,v.placa].filter(Boolean).join(' '):''; }
    if (mod.beforeSave) Object.assign(data, mod.beforeSave(data) || data);
    try {
      if (rec) await update(mod.col, rec.id, data); else await create(mod.col, data);
      closeModal(); toast('Salvo ✔'); render();
    } catch (err) { toast(err.message); }
  };
}
async function genericView(modKey) {
  const mod = MODULES[modKey];
  const rows = await load(mod.col);
  const extra = mod.extra ? await mod.extra(rows) : '';
  return `${extra}<div class="toolbar">
      <input id="filter" type="search" placeholder="Filtrar...">
      <div class="spacer"></div>
      <button class="btn" id="btnCSV">Exportar CSV</button>
      <button class="btn btn-primary" id="btnNew">+ Novo</button></div>
    <div class="table-wrap"><table><thead><tr>${mod.columns.map(c=>`<th>${c[1]}</th>`).join('')}<th>Ações</th></tr></thead>
    <tbody id="tbody"></tbody></table><div id="empty" class="empty hidden">Nenhum registro ainda.</div></div>
    <script>
    (function(){
      const rows=${JSON.stringify(rows)}; const cols=${JSON.stringify(mod.columns.map(c=>c[0]))};
      const fmt=${JSON.stringify(mod.columns.map(c=>c[2]?String(c[2]):null))};
      window.__rows=rows;
      function draw(q=''){
        const list=rows.filter(r=>!q||JSON.stringify(r).toLowerCase().includes(q.toLowerCase()));
        document.getElementById('tbody').innerHTML=list.map(r=>'<tr>'+cols.map((c,i)=>{
          let v=r[c]; if(fmt[i]){ try{ v=eval('('+fmt[i]+')')(r);}catch(e){} }
          return '<td>'+(v==null||v===''?'—':v)+'</td>';}).join('')
          +'<td style="white-space:nowrap"><span data-actions="'+r.id+'"></span>'
          +'<button class="btn btn-sm" data-edit="'+r.id+'">Editar</button> '
          +'<button class="btn btn-sm btn-danger" data-del="'+r.id+'">Excluir</button></td></tr>').join('');
        document.getElementById('empty').classList.toggle('hidden', list.length>0);
        document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>window.__edit(b.dataset.edit));
        document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>window.__del(b.dataset.del));
        if(window.__rowActions) document.querySelectorAll('[data-actions]').forEach(s=>{
          const r=rows.find(x=>x.id===s.dataset.actions); s.innerHTML=window.__rowActions(r)+' ';
          s.querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>window.__act(b.dataset.act,b.dataset.id));});
      }
      draw();
      document.getElementById('filter').oninput=e=>draw(e.target.value);
      document.getElementById('btnNew').onclick=()=>window.__new();
      document.getElementById('btnCSV').onclick=()=>window.__csv();
    })();
    <\/script>`;
}
function wireGeneric(modKey) {
  const mod = MODULES[modKey];
  window.__new = () => openForm(modKey);
  window.__edit = async (id) => openForm(modKey, (await getCol(mod.col)).find(r=>r.id===id));
  window.__del = async (id) => { if (confirm('Excluir este registro?')) { await remove(mod.col,id); toast('Excluído'); render(); } };
  window.__rowActions = mod.rowActions || null;
  window.__act = async (act, id) => {
    if (act === 'ficha') return clientFile(id);
    if (act === 'historicoVeiculo') return vehicleHistory(id);
  };
  window.__csv = async () => downloadCSV(modKey + '.csv', await getCol(mod.col));
}
function downloadCSV(name, rows) {
  if (!rows.length) return toast('Nada para exportar');
  const keys = [...new Set(rows.flatMap(r => Object.keys(r).filter(k => !k.startsWith('_'))))];
  const csv = [keys.join(';')].concat(rows.map(r => keys.map(k => {
    let v = r[k]; if (v && typeof v === 'object') v = JSON.stringify(v);
    return '"' + String(v ?? '').replace(/"/g,'""') + '"'; }).join(';'))).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff'+csv], {type:'text/csv;charset=utf-8'}));
  a.download = name; a.click();
}
async function clientFile(id) {
  const [clients, vehicles, orders, quotes, tx, appointments, contracts] = await Promise.all(
    ['clients','vehicles','orders','quotes','transactions','appointments','contracts'].map(getCol));
  const c = clients.find(x=>x.id===id); if (!c) return;
  const myOrders = orders.filter(o=>o.clienteId===id), myQuotes = quotes.filter(q=>q.clienteId===id);
  const myTx = tx.filter(t=>t.clienteId===id);
  const pendente = myTx.filter(t=>t.tipo==='receita'&&t.status!=='pago')
    .reduce((s,t)=>s+Math.max(0,num(t.valor)-num(t.valorPago)),0);
  openModal('Ficha do cliente', `
    <p><strong>${esc(c.nome)}</strong> · ${esc(c.whatsapp||c.telefone||'')} · ${esc(c.cidade||'')}</p>
    <p style="color:var(--muted)">${esc(c.endereco||'')} ${c.origem?'· Origem: '+esc(c.origem):''}</p>
    <p style="margin:10px 0">Total contratado: <strong>${money(myOrders.filter(o=>o.status==='concluida').reduce((s,o)=>s+num(o.total),0))}</strong>
    · Pendente: <strong class="${pendente>0?'neg':''}">${money(pendente)}</strong></p>
    <h4>Veículos</h4>${vehicles.filter(v=>v.clienteId===id).map(v=>`<p>🚗 ${esc([v.marca,v.modelo,v.ano,v.placa].filter(Boolean).join(' '))}</p>`).join('')||'<p>—</p>'}
    <h4 style="margin-top:12px">Ordens de serviço</h4>
    ${myOrders.map(o=>`<p>OS #${o.numero} · ${fmtDate(o.dataAbertura)} · ${money(o.total)} · ${pill(o.status)}</p>`).join('')||'<p>—</p>'}
    <h4 style="margin-top:12px">Orçamentos</h4>
    ${myQuotes.map(q=>`<p>#${q.numero} · ${fmtDate(q.data)} · ${money(q.total)} · ${pill(q.status)}</p>`).join('')||'<p>—</p>'}
    <h4 style="margin-top:12px">Contratos</h4>
    ${contracts.filter(x=>x.clienteId===id).map(x=>`<p>Contrato #${x.numero} · ${esc(contractTipo(x))} · ${money(x.valor)} · ${pill(x.status)}</p>`).join('')||'<p>—</p>'}
    <h4 style="margin-top:12px">Pagamentos</h4>
    ${myTx.map(t=>`<p>${fmtDate(t.data)} · ${esc(t.descricao||'')} · ${money(t.valor)} · ${pill(t.status)}</p>`).join('')||'<p>—</p>'}
    <h4 style="margin-top:12px">Agendamentos</h4>
    ${appointments.filter(a=>a.clienteId===id).map(a=>`<p>${fmtDate(a.data)} ${esc(a.horario||'')} · ${esc(a.tipo||'')} · ${pill(a.status)}</p>`).join('')||'<p>—</p>'}
    ${c.whatsapp?`<div class="modal-actions"><a class="btn btn-primary" target="_blank"
      href="https://wa.me/55${digits(c.whatsapp)}?text=${encodeURIComponent('Olá '+c.nome+'! Aqui é da '+settings.empresa+'.')}">Mensagem no WhatsApp</a></div>`:''}`);
}
async function vehicleHistory(id) {
  const [vehicles, orders, rescues] = await Promise.all(['vehicles','orders','rescues'].map(getCol));
  const v = vehicles.find(x=>x.id===id); if (!v) return;
  const events = [
    ...orders.filter(o=>o.veiculoId===id).map(o=>({d:o.dataAbertura,t:`OS #${o.numero} — ${o.problema||''} (${money(o.total)}) ${o.status}`})),
    ...rescues.filter(r=>r.veiculoId===id).map(r=>({d:r.data,t:`Socorro #${r.numero} — ${r.problema||''} (${r.status})`}))
  ].sort((a,b)=>String(b.d).localeCompare(String(a.d)));
  openModal('Histórico do veículo', `
    <p><strong>${esc([v.marca,v.modelo,v.ano].filter(Boolean).join(' '))}</strong> · Placa ${esc(v.placa||'—')}
    · ${esc(v.cor||'')} · ${esc(v.motorizacao||'')} · ${num(v.quilometragem).toLocaleString('pt-BR')} km</p>
    <p style="color:var(--muted)">Proprietário: ${esc(v.clienteNome||'—')}</p>
    ${v.observacoes?`<p style="margin-top:8px">${esc(v.observacoes)}</p>`:''}
    ${v.recomendacoes?`<p style="margin-top:8px"><strong>Recomendações:</strong> ${esc(v.recomendacoes)}</p>`:''}
    <h4 style="margin:14px 0 8px">Linha do tempo</h4>
    ${events.map(e=>`<p>📅 ${fmtDate(e.d)} · ${esc(e.t)}</p>`).join('')||'<p>Nenhum atendimento registrado.</p>'}`);
}

/* ---------- Dashboard ---------- */
function kpi(label, value, sub='') {
  return `<div class="card kpi"><div class="label">${label}</div><div class="value">${value}</div>
    ${sub?`<div class="sub">${sub}</div>`:''}</div>`;
}
function hbars(items) {
  if (!items.length) return '<p class="empty">Sem dados no período.</p>';
  const max = Math.max(...items.map(i=>Math.abs(i.valor)), 1);
  return items.map(i=>`<div class="hbar"><span class="name" title="${esc(i.nome)}">${esc(i.nome)}</span>
    <div class="track"><div class="fill" style="width:${Math.abs(i.valor)/max*100}%"></div></div>
    <strong>${money(i.valor)}</strong></div>`).join('');
}
async function dashboardView() {
  const now = new Date();
  const from = new URLSearchParams(location.hash.split('?')[1]||'').get('from') || (now.getFullYear()+'-01-01');
  const to = new URLSearchParams(location.hash.split('?')[1]||'').get('to') || todayISO();
  const d = await api(`/api/dashboard?from=${from}&to=${to}`);
  const maxMes = Math.max(...d.meses.flatMap(m=>[m.receitas,m.despesas]), 1);
  const chart = `<div class="chart-bars">${d.meses.map(m=>`<div class="chart-col">
    <div class="chart-pair">
      <div class="chart-bar rec" style="height:${m.receitas/maxMes*100}%" title="Receitas ${m.mes}: ${money(m.receitas)}"></div>
      <div class="chart-bar desp" style="height:${m.despesas/maxMes*100}%" title="Despesas ${m.mes}: ${money(m.despesas)}"></div>
    </div><small>${m.mes.slice(5)}/${m.mes.slice(2,4)}</small></div>`).join('')}</div>
    <p style="color:var(--muted);font-size:.82rem">🟧 Receitas &nbsp; ⬛ Despesas (12 meses)</p>`;
  return `<div class="toolbar">
      <label>De <input type="date" id="dFrom" value="${from}"></label>
      <label>Até <input type="date" id="dTo" value="${to}"></label>
      <button class="btn" id="dApply">Filtrar período</button>
      <div class="spacer"></div>
      <button class="btn" onclick="location.hash='#agenda'">+ Agendamento</button>
      <button class="btn" onclick="location.hash='#orcamentos'">+ Orçamento</button>
      <button class="btn btn-primary" onclick="location.hash='#ordens'">+ Ordem de serviço</button>
    </div>
    <div class="grid grid-kpi">
      ${kpi('Receita do dia', money(d.receitaDia))}
      ${kpi('Receita da semana', money(d.receitaSemana))}
      ${kpi('Receita do mês', money(d.receitaMes))}
      ${kpi('Receita do ano', money(d.receitaAno))}
      ${kpi('Receitas (período)', money(d.recPeriodo))}
      ${kpi('Despesas (período)', money(d.despPeriodo))}
      ${kpi('Lucro bruto', money(d.lucroBruto), 'receitas − custos diretos das OS')}
      ${kpi('Resultado líquido', `<span class="${d.resultadoLiquido>=0?'pos':'neg'}">${money(d.resultadoLiquido)}</span>`, 'margem '+d.margem.toFixed(1)+'%')}
      ${kpi('Saldo disponível', money(d.saldo), 'tudo que entrou − saiu')}
      ${kpi('A receber', money(d.aReceber))}
      ${kpi('A pagar', money(d.aPagar))}
      ${kpi('Ticket médio', money(d.ticketMedio))}
      ${kpi('Serviços realizados', d.servicosRealizados)}
      ${kpi('Socorros realizados', d.socorrosRealizados)}
      ${kpi('A domicílio', d.domicilio)}
      ${kpi('Agendados', d.agendados, d.emAndamento+' em andamento · '+d.pendentes+' OS abertas')}
      ${kpi('Orçamentos aguardando', d.orcamentosAguardando, 'conversão '+d.conversao.toFixed(0)+'%')}
      ${kpi('Clientes', d.clientesTotal, d.clientesNovos+' novos no período')}
      ${kpi('Km percorrida', num(d.km).toLocaleString('pt-BR')+' km', 'combustível '+money(d.combustivel))}
    </div>
    <div class="grid grid-2" style="margin-top:14px">
      <div class="card"><h3>Receitas × Despesas</h3>${chart}</div>
      <div class="card"><h3>Faturamento por categoria</h3>${hbars(d.faturamentoCategoria)}</div>
      <div class="card"><h3>Despesas por categoria</h3>${hbars(d.despesasCategoria)}</div>
      <div class="card"><h3>Formas de pagamento</h3>${hbars(d.formasPagamento)}</div>
      <div class="card"><h3>Socorros × Domicílio</h3>${hbars(d.socorroVsDomicilio.map(x=>({nome:x.nome,valor:x.valor})))}</div>
      <div class="card"><h3>OS mais lucrativas</h3>${hbars(d.servicosLucrativos)}</div>
      <div class="card"><h3>Regiões com maior demanda</h3>${hbars(d.regioes)}</div>
      <div class="card"><h3>Serviços por mês</h3>${hbars(d.meses.filter(m=>m.servicos>0).map(m=>({nome:m.mes,valor:m.servicos})))}</div>
    </div>
    <script>document.getElementById('dApply').onclick=()=>{
      location.hash='#dashboard?from='+document.getElementById('dFrom').value+'&to='+document.getElementById('dTo').value;};<\/script>`;
}

/* ---------- Agenda ---------- */
const APPT_FIELDS = [F.client(),F.vehicle(),F.text('telefone','Telefone/WhatsApp'),
  F.sel('tipo','Tipo',['socorro','domicilio','diagnostico','revisao','outro']),
  F.area('problema','Descrição do problema'),F.date('data','Data'),F.time('horario','Horário'),
  F.text('duracao','Duração estimada'),F.text('endereco','Endereço completo'),F.text('cidade','Cidade'),
  F.num('valorPrevisto','Valor previsto (R$)'),F.text('responsavel','Responsável'),
  F.sel('prioridade','Prioridade',['baixa','media','alta','urgente']),
  F.sel('status','Status',['pendente','confirmado','concluido','cancelado']),F.area('observacoes','Observações')];
MODULES.agenda = { title:'Agenda', icon:'📅', col:'appointments', fields:APPT_FIELDS,
  defaults:()=>({data:todayISO(),status:'pendente',tipo:'domicilio'}) };
async function agendaView() {
  const rows = (await load('appointments')).sort((a,b)=>(a.data+a.horario).localeCompare(b.data+b.horario));
  const now = new Date(); const y=now.getFullYear(), m=now.getMonth();
  const first = new Date(y,m,1), days = new Date(y,m+1,0).getDate();
  let cells = '';
  for (let i=0;i<first.getDay();i++) cells += '<div></div>';
  for (let day=1; day<=days; day++) {
    const iso = `${y}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    const evs = rows.filter(r=>r.data===iso);
    cells += `<div class="cal-day ${iso===todayISO()?'today':''}"><span class="d">${day}</span>
      ${evs.map(e=>`<div class="cal-ev" data-ev="${e.id}">${esc(e.horario||'')} ${esc(e.clienteNome||e.tipo||'')}</div>`).join('')}</div>`;
  }
  const upcoming = rows.filter(r=>r.data>=todayISO() && r.status!=='cancelado');
  const conflicts = upcoming.filter((a,i)=>upcoming.some((b,j)=>j!==i&&b.data===a.data&&b.horario&&b.horario===a.horario));
  return `<div class="toolbar"><strong>${now.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}</strong>
      ${conflicts.length?`<span class="pill red">⚠️ ${conflicts.length} conflito(s) de horário</span>`:''}
      <div class="spacer"></div><button class="btn btn-primary" id="btnNewAppt">+ Novo agendamento</button></div>
    <div class="calendar">${cells}</div>
    <h3 style="margin:20px 0 10px">Próximos atendimentos</h3>
    <div class="table-wrap"><table><thead><tr><th>Data</th><th>Cliente</th><th>Tipo</th><th>Endereço</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead>
    <tbody>${upcoming.map(r=>`<tr><td>${fmtDate(r.data)} ${esc(r.horario||'')}</td><td>${esc(r.clienteNome||'—')}<br><small>${esc(r.veiculoNome||'')}</small></td>
      <td>${esc(r.tipo||'')}</td><td>${esc(r.endereco||'')}</td><td>${money(r.valorPrevisto)}</td><td>${pill(r.status)}</td>
      <td style="white-space:nowrap">
        ${r.telefone?`<a class="btn btn-sm" target="_blank" href="https://wa.me/55${digits(r.telefone)}">WhatsApp</a>`:''}
        ${r.endereco?`<a class="btn btn-sm" target="_blank" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(r.endereco)}">Maps</a>`:''}
        <button class="btn btn-sm" data-edit="${r.id}">Editar</button>
        <button class="btn btn-sm" data-dup="${r.id}">Duplicar</button>
        <button class="btn btn-sm btn-danger" data-del="${r.id}">Excluir</button></td></tr>`).join('')
      || '<tr><td colspan="7" class="empty">Nenhum agendamento futuro.</td></tr>'}</tbody></table></div>
    <script>
      document.getElementById('btnNewAppt').onclick=()=>window.__new();
      document.querySelectorAll('[data-edit],[data-ev]').forEach(b=>b.onclick=()=>window.__edit(b.dataset.edit||b.dataset.ev));
      document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>window.__del(b.dataset.del));
      document.querySelectorAll('[data-dup]').forEach(b=>b.onclick=()=>window.__dup(b.dataset.dup));
    <\/script>`;
}
function wireAgenda() {
  wireGeneric('agenda');
  window.__dup = async (id) => {
    const r = (await getCol('appointments')).find(x=>x.id===id);
    const copy = {...r}; delete copy.id; delete copy._createdAt; delete copy._updatedAt;
    await create('appointments', copy); toast('Duplicado ✔'); render();
  };
}

/* ---------- Itens (serviços/peças) de OS e orçamento ---------- */
function itemsEditor(items=[]) {
  const row = (it={}) => `<tr>
    <td><input class="it-desc" value="${esc(it.descricao||'')}" placeholder="Descrição"></td>
    <td><select class="it-tipo"><option value="servico" ${it.tipo==='servico'?'selected':''}>Serviço</option>
      <option value="peca" ${it.tipo==='peca'?'selected':''}>Peça</option></select></td>
    <td><input class="it-qtd" type="number" step="0.01" value="${it.quantidade??1}" style="width:70px"></td>
    <td><input class="it-custo" type="number" step="0.01" value="${it.custo??''}" placeholder="Custo" style="width:100px"></td>
    <td><input class="it-valor" type="number" step="0.01" value="${it.valor??''}" placeholder="Valor" style="width:100px"></td>
    <td><input class="it-stock" type="hidden" value="${esc(it.stockId||'')}">
      <button type="button" class="btn btn-sm btn-danger it-del">✕</button></td></tr>`;
  return `<h4 style="margin:16px 0 8px">Serviços e peças</h4>
    <div class="table-wrap"><table class="items-table"><thead><tr><th>Descrição</th><th>Tipo</th><th>Qtd</th>
    <th>Custo un.</th><th>Valor un.</th><th></th></tr></thead>
    <tbody id="itemsBody">${items.map(row).join('') || row()}</tbody></table></div>
    <button type="button" class="btn btn-sm" id="addItem" style="margin-top:8px">+ Adicionar item</button>
    <p style="margin-top:10px">Total dos itens: <strong id="itemsTotal">R$ 0,00</strong></p>
    <script>
    (function(){
      const body=document.getElementById('itemsBody');
      function recalc(){ let t=0; body.querySelectorAll('tr').forEach(tr=>{
        t+=num(tr.querySelector('.it-qtd').value)*num(tr.querySelector('.it-valor').value);});
        document.getElementById('itemsTotal').textContent=money(t); }
      body.addEventListener('input',recalc);
      body.addEventListener('click',e=>{ if(e.target.classList.contains('it-del')){e.target.closest('tr').remove();recalc();} });
      document.getElementById('addItem').onclick=()=>{ body.insertAdjacentHTML('beforeend', ${JSON.stringify(row())}); };
      recalc();
      window.__readItems=()=>[...body.querySelectorAll('tr')].map(tr=>({
        descricao:tr.querySelector('.it-desc').value, tipo:tr.querySelector('.it-tipo').value,
        quantidade:num(tr.querySelector('.it-qtd').value)||1,
        custo:tr.querySelector('.it-custo').value===''?null:num(tr.querySelector('.it-custo').value),
        valor:tr.querySelector('.it-valor').value===''?null:num(tr.querySelector('.it-valor').value),
        stockId:tr.querySelector('.it-stock').value||null
      })).filter(i=>i.descricao);
    })();
    <\/script>`;
}
function calcTotals(r) {
  const items = r.itens || [];
  const itensTotal = items.reduce((s,i)=>s+num(i.quantidade)*num(i.valor),0);
  const itensCusto = items.reduce((s,i)=>s+num(i.quantidade)*num(i.custo),0);
  r.total = itensTotal + num(r.maoObra) + num(r.taxaDeslocamento) + num(r.acrescimos) - num(r.descontos);
  r.custoTotal = itensCusto + num(r.custosOperacionais);
  r.lucro = r.total - r.custoTotal;
  r.margem = r.total > 0 ? (r.lucro / r.total) * 100 : 0;
  return r;
}
async function ensureTransaction(sourceRef, data) {
  const tx = await load('transactions');
  if (tx.some(t => t.sourceRef === sourceRef)) return false;   // nunca duplica receita
  await create('transactions', { ...data, sourceRef });
  return true;
}
async function applyStock(order) {
  if (order.estoqueBaixado) return;
  const stock = await load('stock');
  for (const it of order.itens || []) {
    if (it.tipo === 'peca' && it.stockId) {
      const s = stock.find(x=>x.id===it.stockId);
      if (s) await update('stock', s.id, { ...s, quantidade: num(s.quantidade) - num(it.quantidade) });
    }
  }
  order.estoqueBaixado = true;
}

/* ---------- Ordens de Serviço ---------- */
const ORDER_FIELDS = [F.client(),F.vehicle(),
  F.sel('tipoAtendimento','Tipo de atendimento',['socorro','domicilio','diagnostico','preventiva','corretiva']),
  F.date('dataAbertura','Data de abertura'),F.date('dataConclusao','Data de conclusão'),
  F.text('endereco','Endereço do serviço'),F.text('cidade','Cidade'),F.int('quilometragem','Km do veículo'),
  F.area('problema','Problema relatado'),F.area('diagnostico','Diagnóstico técnico'),
  F.num('maoObra','Mão de obra extra (R$)'),F.num('taxaDeslocamento','Taxa de deslocamento (R$)'),
  F.num('descontos','Descontos (R$)'),F.num('acrescimos','Acréscimos (R$)'),
  F.num('custosOperacionais','Custos operacionais (R$)'),
  F.sel('formaPagamento','Forma de pagamento',['Pix','Dinheiro','Cartão de crédito','Cartão de débito','Transferência','A prazo']),
  F.sel('situacaoFinanceira','Situação financeira',['pendente','parcial','pago']),
  F.sel('status','Status',['aberta','em_andamento','concluida','cancelada']),
  F.text('garantia','Condições de garantia'),F.area('observacoes','Observações técnicas')];
MODULES.ordens = { title:'Ordens de Serviço', icon:'🧾', col:'orders', fields:ORDER_FIELDS,
  defaults:()=>({dataAbertura:todayISO(),status:'aberta',situacaoFinanceira:'pendente',garantia:settings.garantiaPadrao||''}) };
async function ordersView() {
  const rows = (await load('orders')).sort((a,b)=>(b.numero||0)-(a.numero||0));
  return `<div class="toolbar"><input id="filter" type="search" placeholder="Filtrar OS, cliente, placa...">
    <div class="spacer"></div><button class="btn" id="btnCSV">Exportar CSV</button>
    <button class="btn btn-primary" id="btnNew">+ Nova OS</button></div>
  <div class="table-wrap"><table><thead><tr><th>OS</th><th>Cliente / Veículo</th><th>Tipo</th><th>Total</th>
    <th>Lucro</th><th>Financeiro</th><th>Status</th><th>Ações</th></tr></thead><tbody id="tbody">
    ${rows.map(r=>`<tr data-search="${esc(JSON.stringify(r).toLowerCase())}">
      <td>#${r.numero||''}<br><small>${fmtDate(r.dataAbertura)}</small></td>
      <td>${esc(r.clienteNome||'—')}<br><small>${esc(r.veiculoNome||'')}</small></td>
      <td>${esc(r.tipoAtendimento||'')}</td><td>${money(r.total)}</td>
      <td class="${num(r.lucro)>=0?'pos':'neg'}">${money(r.lucro)}<br><small>${num(r.margem).toFixed(0)}%</small></td>
      <td>${pill(r.situacaoFinanceira)}</td><td>${pill(r.status)}</td>
      <td style="white-space:nowrap">
        ${r.status!=='concluida'&&r.status!=='cancelada'?`<button class="btn btn-sm" data-finish="${r.id}">✔ Concluir</button>`:''}
        <button class="btn btn-sm" data-print="${r.id}">🖨 Imprimir</button>
        <button class="btn btn-sm" data-edit="${r.id}">Editar</button>
        <button class="btn btn-sm" data-dup="${r.id}">Duplicar</button>
        <button class="btn btn-sm btn-danger" data-del="${r.id}">Excluir</button></td></tr>`).join('')
      || '<tr><td colspan="8" class="empty">Nenhuma ordem de serviço ainda.</td></tr>'}
  </tbody></table></div>
  <script>
    document.getElementById('btnNew').onclick=()=>window.__newOrder();
    document.getElementById('btnCSV').onclick=()=>window.__csv();
    document.getElementById('filter').oninput=e=>{const q=e.target.value.toLowerCase();
      document.querySelectorAll('#tbody tr').forEach(tr=>tr.style.display=!q||tr.dataset.search.includes(q)?'':'none');};
    document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>window.__editOrder(b.dataset.edit));
    document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>window.__del(b.dataset.del));
    document.querySelectorAll('[data-dup]').forEach(b=>b.onclick=()=>window.__dupOrder(b.dataset.dup));
    document.querySelectorAll('[data-print]').forEach(b=>b.onclick=()=>window.__printOrder(b.dataset.print));
    document.querySelectorAll('[data-finish]').forEach(b=>b.onclick=()=>window.__finishOrder(b.dataset.finish));
  <\/script>`;
}
async function openOrderForm(rec=null) {
  const base = rec || MODULES.ordens.defaults();
  const fields = await Promise.all(ORDER_FIELDS.map(f=>fieldHTML(f,base)));
  openModal(rec ? 'Editar OS #'+rec.numero : 'Nova ordem de serviço', `
    <form id="orderForm"><div class="form-grid">${fields.join('')}</div>
    ${itemsEditor(base.itens||[])}
    <div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary">Salvar OS</button></div></form>`);
  $('#orderForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target); const data = { ...(rec||{}) };
    for (const f of ORDER_FIELDS) { let v=fd.get(f.name); if(f.type==='number') v=v===''?null:Number(v); data[f.name]=v; }
    data.itens = window.__readItems();
    if (data.clienteId) { const c=(await getCol('clients')).find(x=>x.id===data.clienteId); data.clienteNome=c?c.nome:''; data.clienteWhatsapp=c?c.whatsapp:''; }
    if (data.veiculoId) { const v=(await getCol('vehicles')).find(x=>x.id===data.veiculoId);
      data.veiculoNome=v?[v.marca,v.modelo,v.ano,v.placa].filter(Boolean).join(' '):''; }
    calcTotals(data);
    try {
      let saved = rec ? await update('orders', rec.id, data) : await create('orders', data);
      if (saved.status === 'concluida') saved = await concludeOrder(saved, false);
      closeModal(); toast('OS salva ✔'); render();
    } catch (err) { toast(err.message); }
  };
}
async function concludeOrder(order, announce=true) {
  order = calcTotals({ ...order, status:'concluida', dataConclusao: order.dataConclusao || todayISO() });
  await applyStock(order);
  await ensureTransaction('os:'+order.id, {
    tipo:'receita', descricao:'OS #'+order.numero+' — '+(order.clienteNome||''),
    categoria: order.tipoAtendimento==='socorro' ? 'Socorro mecânico' : 'Mecânica a domicílio',
    clienteId: order.clienteId||null, clienteNome: order.clienteNome||'', ordemId: order.id,
    data: order.dataConclusao, dataVencimento: order.dataConclusao,
    dataPagamento: order.situacaoFinanceira==='pago' ? order.dataConclusao : '',
    valor: order.total, valorPago: order.situacaoFinanceira==='pago' ? order.total : 0,
    formaPagamento: order.formaPagamento||'', conta:'', status: order.situacaoFinanceira||'pendente',
    observacoes:'' });
  const saved = await update('orders', order.id, order);
  if (announce) toast('OS concluída: financeiro e estoque atualizados ✔');
  return saved;
}
function wireOrders() {
  wireGeneric('ordens');
  window.__newOrder = () => openOrderForm();
  window.__editOrder = async (id) => openOrderForm((await getCol('orders')).find(r=>r.id===id));
  window.__dupOrder = async (id) => { const r={...(await getCol('orders')).find(x=>x.id===id)};
    delete r.id; delete r.numero; delete r._createdAt; delete r._updatedAt; r.status='aberta'; r.estoqueBaixado=false;
    await create('orders', r); toast('OS duplicada ✔'); render(); };
  window.__finishOrder = async (id) => { const r=(await getCol('orders')).find(x=>x.id===id);
    await concludeOrder(r); render(); };
  window.__printOrder = async (id) => printDocument('os', (await getCol('orders')).find(r=>r.id===id));
}

/* ---------- Orçamentos ---------- */
const QUOTE_FIELDS = [F.client(),F.vehicle(),F.date('data','Data'),F.date('validade','Validade'),
  F.area('descricao','Descrição do serviço'),F.num('maoObra','Mão de obra extra (R$)'),
  F.num('taxaDeslocamento','Deslocamento (R$)'),F.num('descontos','Descontos (R$)'),
  F.num('acrescimos','Acréscimos (R$)'),F.num('custosOperacionais','Custo estimado extra (R$)'),
  F.text('condicoesPagamento','Condições de pagamento'),
  F.sel('status','Status',['elaboracao','enviado','aguardando','aprovado','reprovado','expirado','convertido']),
  F.area('observacoes','Observações')];
MODULES.orcamentos = { title:'Orçamentos', icon:'📋', col:'quotes', fields:QUOTE_FIELDS,
  defaults:()=>({data:todayISO(),status:'elaboracao'}) };
async function quotesView() {
  const rows = (await load('quotes')).sort((a,b)=>(b.numero||0)-(a.numero||0));
  return `<div class="toolbar"><div class="spacer"></div>
    <button class="btn btn-primary" id="btnNew">+ Novo orçamento</button></div>
  <div class="table-wrap"><table><thead><tr><th>#</th><th>Cliente / Veículo</th><th>Total</th><th>Margem prev.</th>
    <th>Validade</th><th>Status</th><th>Ações</th></tr></thead><tbody>
    ${rows.map(r=>`<tr><td>#${r.numero||''}<br><small>${fmtDate(r.data)}</small></td>
      <td>${esc(r.clienteNome||'—')}<br><small>${esc(r.veiculoNome||'')}</small></td>
      <td>${money(r.total)}</td><td>${num(r.margem).toFixed(0)}%</td><td>${fmtDate(r.validade)}</td>
      <td>${pill(r.status)}</td>
      <td style="white-space:nowrap">
        ${['aprovado','aguardando','enviado'].includes(r.status)?`<button class="btn btn-sm" data-convert="${r.id}">➜ Virar OS</button>
        <button class="btn btn-sm" data-schedule="${r.id}">➜ Agendar</button>`:''}
        <button class="btn btn-sm" data-print="${r.id}">🖨 Imprimir</button>
        <button class="btn btn-sm" data-edit="${r.id}">Editar</button>
        <button class="btn btn-sm btn-danger" data-del="${r.id}">Excluir</button></td></tr>`).join('')
      || '<tr><td colspan="7" class="empty">Nenhum orçamento ainda.</td></tr>'}
  </tbody></table></div>
  <script>
    document.getElementById('btnNew').onclick=()=>window.__newQuote();
    document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>window.__editQuote(b.dataset.edit));
    document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>window.__del(b.dataset.del));
    document.querySelectorAll('[data-print]').forEach(b=>b.onclick=()=>window.__printQuote(b.dataset.print));
    document.querySelectorAll('[data-convert]').forEach(b=>b.onclick=()=>window.__convertQuote(b.dataset.convert));
    document.querySelectorAll('[data-schedule]').forEach(b=>b.onclick=()=>window.__scheduleQuote(b.dataset.schedule));
  <\/script>`;
}
async function openQuoteForm(rec=null) {
  const base = rec || MODULES.orcamentos.defaults();
  const fields = await Promise.all(QUOTE_FIELDS.map(f=>fieldHTML(f,base)));
  openModal(rec ? 'Editar orçamento #'+rec.numero : 'Novo orçamento', `
    <form id="quoteForm"><div class="form-grid">${fields.join('')}</div>
    ${itemsEditor(base.itens||[])}
    <div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary">Salvar orçamento</button></div></form>`);
  $('#quoteForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target); const data = { ...(rec||{}) };
    for (const f of QUOTE_FIELDS) { let v=fd.get(f.name); if(f.type==='number') v=v===''?null:Number(v); data[f.name]=v; }
    data.itens = window.__readItems();
    if (data.clienteId) { const c=(await getCol('clients')).find(x=>x.id===data.clienteId); data.clienteNome=c?c.nome:''; }
    if (data.veiculoId) { const v=(await getCol('vehicles')).find(x=>x.id===data.veiculoId);
      data.veiculoNome=v?[v.marca,v.modelo,v.ano,v.placa].filter(Boolean).join(' '):''; }
    calcTotals(data);
    try { rec ? await update('quotes', rec.id, data) : await create('quotes', data);
      closeModal(); toast('Orçamento salvo ✔'); render(); } catch (err) { toast(err.message); }
  };
}
function wireQuotes() {
  wireGeneric('orcamentos');
  window.__newQuote = () => openQuoteForm();
  window.__editQuote = async (id) => openQuoteForm((await getCol('quotes')).find(r=>r.id===id));
  window.__printQuote = async (id) => printDocument('orcamento', (await getCol('quotes')).find(r=>r.id===id));
  window.__convertQuote = async (id) => {
    const q = (await getCol('quotes')).find(r=>r.id===id);
    const order = await create('orders', { clienteId:q.clienteId, clienteNome:q.clienteNome,
      veiculoId:q.veiculoId, veiculoNome:q.veiculoNome, tipoAtendimento:'domicilio',
      dataAbertura:todayISO(), problema:q.descricao||'', itens:q.itens||[],
      maoObra:q.maoObra, taxaDeslocamento:q.taxaDeslocamento, descontos:q.descontos,
      acrescimos:q.acrescimos, custosOperacionais:q.custosOperacionais,
      status:'aberta', situacaoFinanceira:'pendente', orcamentoId:q.id,
      ...calcTotals({itens:q.itens||[],maoObra:q.maoObra,taxaDeslocamento:q.taxaDeslocamento,
        descontos:q.descontos,acrescimos:q.acrescimos,custosOperacionais:q.custosOperacionais}) });
    await update('quotes', q.id, { ...q, status:'convertido', ordemId:order.id });
    toast('Orçamento convertido em OS #'+order.numero+' ✔'); location.hash='#ordens';
  };
  window.__scheduleQuote = async (id) => {
    const q = (await getCol('quotes')).find(r=>r.id===id);
    await create('appointments', { clienteId:q.clienteId, clienteNome:q.clienteNome,
      veiculoId:q.veiculoId, veiculoNome:q.veiculoNome, tipo:'domicilio',
      problema:q.descricao||'', data:todayISO(), valorPrevisto:q.total, status:'pendente', orcamentoId:q.id });
    toast('Agendamento criado a partir do orçamento ✔'); location.hash='#agenda';
  };
}

/* ---------- Contratos (assinatura digital via WhatsApp) ---------- */
const CONTRACT_FIELDS = [F.client(),F.text('clienteNome','Nome do cliente *',{required:true}),
  F.text('clienteWhatsapp','WhatsApp do cliente *',{required:true}),
  F.text('clienteDocumento','CPF/CNPJ do cliente'),F.vehicle(),
  F.text('veiculoMarca','Marca do veículo'),F.text('veiculoModelo','Modelo do veículo'),
  F.text('veiculoPlaca','Placa'),
  F.sel('tipo','Tipo de contrato',['conserto','socorro','manutencao','diagnostico','outro']),
  F.area('descricao','Descrição do serviço *'),
  F.num('valor','Valor total (R$)'),
  F.sel('formaPagamento','Forma de pagamento',['Pix','Dinheiro','Cartão de crédito','Cartão de débito','Transferência','A prazo']),
  F.text('prazo','Prazo'),F.text('garantia','Garantia'),
  F.area('clausulas','Cláusulas / condições adicionais'),F.area('observacoes','Observações'),
  F.sel('status','Status',['rascunho','enviado','cancelado'])];
MODULES.contratos = { title:'Contratos', icon:'📝', col:'contracts', fields:CONTRACT_FIELDS,
  defaults:()=>({status:'rascunho',tipo:'conserto',garantia:settings.garantiaPadrao||''}),
  beforeSave:(r)=>{
    // completa dados a partir do cliente/veículo cadastrados, se os campos estiverem vazios
    const c=(cache.clients||[]).find(x=>x.id===r.clienteId);
    if (c) { r.clienteNome=r.clienteNome||c.nome||'';
      r.clienteWhatsapp=r.clienteWhatsapp||c.whatsapp||c.telefone||'';
      r.clienteDocumento=r.clienteDocumento||c.documento||''; }
    const v=(cache.vehicles||[]).find(x=>x.id===r.veiculoId);
    if (v) { r.veiculoMarca=r.veiculoMarca||v.marca||''; r.veiculoModelo=r.veiculoModelo||v.modelo||'';
      r.veiculoPlaca=r.veiculoPlaca||v.placa||''; }
    r.veiculoNome=[r.veiculoMarca,r.veiculoModelo,r.veiculoPlaca].filter(Boolean).join(' ');
    return r; } };
const contractLink = (r) => location.origin + '/contrato/' + r.token;
const contractTipo = (r) => ({conserto:'conserto',socorro:'socorro mecânico',manutencao:'manutenção',
  diagnostico:'diagnóstico',outro:'serviço automotivo'}[r.tipo] || 'serviço automotivo');
async function contractsView() {
  const [rows] = await Promise.all([load('contracts'), load('clients'), load('vehicles')]);
  const list = rows.slice().sort((a,b)=>(b.numero||0)-(a.numero||0));
  return `<div class="toolbar"><input id="filter" type="search" placeholder="Filtrar contrato, cliente, placa...">
    <div class="spacer"></div><button class="btn" id="btnCSV">Exportar CSV</button>
    <button class="btn btn-primary" id="btnNew">+ Novo contrato</button></div>
  <p style="color:var(--muted);margin-bottom:14px">Crie o contrato, toque em <strong>Enviar pelo WhatsApp</strong>:
    abre a conversa do cliente com a mensagem pronta e o link para ele ler e assinar digitalmente.</p>
  <div class="table-wrap"><table><thead><tr><th>Contrato</th><th>Cliente / Veículo</th><th>Tipo</th>
    <th>Valor</th><th>Status</th><th>Assinatura</th><th>Ações</th></tr></thead><tbody id="tbody">
    ${list.map(r=>`<tr data-search="${esc(JSON.stringify(r).toLowerCase())}">
      <td>#${r.numero||''}<br><small>${fmtDate(r._createdAt)}</small></td>
      <td>${esc(r.clienteNome||'—')}<br><small>${esc(r.veiculoNome||'')} · ${esc(r.clienteWhatsapp||'')}</small></td>
      <td>${esc(contractTipo(r))}</td><td>${money(r.valor)}</td><td>${pill(r.status)}</td>
      <td>${r.status==='assinado'?esc(r.assinanteNome||'')+'<br><small>'+fmtDateTime(r.assinadoEm)+'</small>':'—'}</td>
      <td style="white-space:nowrap">
        ${!['assinado','cancelado'].includes(r.status)?`<button class="btn btn-sm btn-primary" data-send="${r.id}">📲 Enviar pelo WhatsApp</button>`:''}
        <button class="btn btn-sm" data-copy="${r.id}">Copiar link</button>
        <button class="btn btn-sm" data-view="${r.id}">Ver</button>
        <button class="btn btn-sm" data-print="${r.id}">🖨 Imprimir</button>
        ${r.status!=='assinado'?`<button class="btn btn-sm" data-edit="${r.id}">Editar</button>`:''}
        <button class="btn btn-sm btn-danger" data-del="${r.id}">Excluir</button></td></tr>`).join('')
      || '<tr><td colspan="7" class="empty">Nenhum contrato ainda. Crie o primeiro!</td></tr>'}
  </tbody></table></div>
  <script>
    document.getElementById('btnNew').onclick=()=>window.__new();
    document.getElementById('btnCSV').onclick=()=>window.__csv();
    document.getElementById('filter').oninput=e=>{const q=e.target.value.toLowerCase();
      document.querySelectorAll('#tbody tr').forEach(tr=>tr.style.display=!q||tr.dataset.search.includes(q)?'':'none');};
    document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>window.__edit(b.dataset.edit));
    document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>window.__del(b.dataset.del));
    document.querySelectorAll('[data-send]').forEach(b=>b.onclick=()=>window.__sendContract(b.dataset.send));
    document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>window.__copyContract(b.dataset.copy));
    document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>window.__viewContract(b.dataset.view));
    document.querySelectorAll('[data-print]').forEach(b=>b.onclick=()=>window.__printContract(b.dataset.print));
  <\/script>`;
}
function wireContracts() {
  wireGeneric('contratos');
  const find = async (id) => (await getCol('contracts')).find(r=>r.id===id);
  window.__sendContract = async (id) => {
    const r = await find(id); if (!r) return;
    const numero = digits(r.clienteWhatsapp);
    if (!numero) return toast('Cadastre o WhatsApp do cliente no contrato');
    const win = window.open('', '_blank');
    const veiculo = [r.veiculoMarca, r.veiculoModelo, r.veiculoPlaca ? 'placa '+r.veiculoPlaca : '']
      .filter(Boolean).join(' ') || r.veiculoNome || 'seu veículo';
    const msg = `Olá, ${r.clienteNome||''}! 🎉 Parabéns, seu contrato de ${contractTipo(r)} ` +
      `do veículo ${veiculo} está pronto!\n\n` +
      `📝 Contrato nº ${r.numero} — ${settings.empresa}\n` +
      `💰 Valor: ${money(r.valor)}${r.formaPagamento ? ' ('+r.formaPagamento+')' : ''}\n\n` +
      `Leia o contrato e assine digitalmente pelo link abaixo:\n${contractLink(r)}\n\n` +
      `Qualquer dúvida, é só chamar aqui. Obrigado pela confiança! 🔧\n— ${settings.empresa}`;
    const destino = 'https://wa.me/' + (numero.startsWith('55') ? numero : '55'+numero) +
      '?text=' + encodeURIComponent(msg);
    try {
      if (r.status !== 'enviado')
        await update('contracts', r.id, { ...r, status:'enviado', enviadoEm:new Date().toISOString() });
      if (win) win.location.href = destino; else window.open(destino, '_blank');
      toast('Contrato marcado como enviado ✔'); render();
    } catch (e) { if (win) win.close(); toast(e.message); }
  };
  window.__copyContract = async (id) => {
    const r = await find(id); if (!r) return;
    try { await navigator.clipboard.writeText(contractLink(r)); toast('Link do contrato copiado ✔'); }
    catch { prompt('Copie o link do contrato:', contractLink(r)); }
  };
  window.__viewContract = async (id) => { const r = await find(id); if (r) window.open(contractLink(r), '_blank'); };
  window.__printContract = async (id) => {
    const r = await find(id); if (!r) return;
    const win = window.open(contractLink(r), '_blank');
    if (win) win.addEventListener('load', () => setTimeout(() => win.print(), 400));
  };
}

/* ---------- Socorros ---------- */
const RESCUE_STATUS = ['recebido','aguardando_confirmacao','confirmado','em_deslocamento','no_local','em_atendimento','concluido','cancelado'];
const RESCUE_FIELDS = [F.client(),F.vehicle(),F.text('clienteNomeManual','Nome (se não cadastrado)'),
  F.text('telefone','Telefone/WhatsApp'),F.date('data','Data'),F.time('horario','Horário da solicitação'),
  F.text('localizacao','Localização / endereço'),F.text('cidade','Cidade'),F.area('problema','Problema relatado'),
  F.sel('prioridade','Prioridade',['baixa','media','alta','urgente']),
  F.num('distanciaEstimada','Distância estimada (km)'),F.num('taxaDeslocamento','Taxa de deslocamento (R$)'),
  F.num('valorServico','Valor do serviço (R$)'),F.num('custos','Custos envolvidos (R$)'),
  F.area('diagnostico','Diagnóstico'),F.area('solucao','Solução aplicada'),
  F.sel('formaPagamento','Forma de pagamento',['Pix','Dinheiro','Cartão de crédito','Cartão de débito','Transferência','A prazo']),
  F.sel('situacaoPagamento','Situação do pagamento',['pendente','parcial','pago']),
  F.sel('status','Status',RESCUE_STATUS),F.area('observacoes','Observações')];
MODULES.socorros = { title:'Socorros', icon:'🚨', col:'rescues', fields:RESCUE_FIELDS,
  defaults:()=>({data:todayISO(),horario:new Date().toTimeString().slice(0,5),status:'recebido',prioridade:'alta',situacaoPagamento:'pendente'}) };
async function rescuesView() {
  const rows = (await load('rescues')).sort((a,b)=>(b.numero||0)-(a.numero||0));
  return `<div class="toolbar"><button class="btn btn-socorro" id="btnNewRescue">🚨 NOVO SOCORRO</button>
    <div class="spacer"></div></div>
  <div class="table-wrap"><table><thead><tr><th>Chamado</th><th>Cliente / Veículo</th><th>Local</th>
    <th>Problema</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead><tbody>
    ${rows.map(r=>`<tr><td>#${r.numero||''}<br><small>${fmtDate(r.data)} ${esc(r.horario||'')}</small></td>
      <td>${esc(r.clienteNome||r.clienteNomeManual||'—')}<br><small>${esc(r.veiculoNome||'')}</small></td>
      <td>${esc(r.localizacao||'')}<br><small>${esc(r.cidade||'')}</small></td>
      <td>${esc((r.problema||'').slice(0,60))}</td>
      <td>${money(num(r.valorServico)+num(r.taxaDeslocamento))}</td><td>${pill(r.status)}</td>
      <td style="white-space:nowrap">
        ${r.telefone?`<a class="btn btn-sm" target="_blank" href="https://wa.me/55${digits(r.telefone)}">WhatsApp</a>`:''}
        ${r.localizacao?`<a class="btn btn-sm" target="_blank" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(r.localizacao)}">Maps</a>`:''}
        ${!['concluido','cancelado'].includes(r.status)?`<button class="btn btn-sm" data-advance="${r.id}">▶ Avançar status</button>
        <button class="btn btn-sm" data-finish="${r.id}">✔ Concluir</button>`:''}
        <button class="btn btn-sm" data-edit="${r.id}">Editar</button>
        <button class="btn btn-sm btn-danger" data-del="${r.id}">Excluir</button></td></tr>`).join('')
      || '<tr><td colspan="7" class="empty">Nenhum socorro registrado ainda.</td></tr>'}
  </tbody></table></div>
  <script>
    document.getElementById('btnNewRescue').onclick=()=>window.__newRescue();
    document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>window.__editRescue(b.dataset.edit));
    document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>window.__del(b.dataset.del));
    document.querySelectorAll('[data-advance]').forEach(b=>b.onclick=()=>window.__advanceRescue(b.dataset.advance));
    document.querySelectorAll('[data-finish]').forEach(b=>b.onclick=()=>window.__finishRescue(b.dataset.finish));
  <\/script>`;
}
async function openRescueForm(rec=null) {
  const base = rec || MODULES.socorros.defaults();
  const fields = await Promise.all(RESCUE_FIELDS.map(f=>fieldHTML(f,base)));
  openModal(rec ? 'Socorro #'+rec.numero : '🚨 Novo socorro', `
    <form id="rescueForm"><div class="form-grid">${fields.join('')}</div>
    ${rec && rec.historicoStatus ? `<p style="margin-top:12px;color:var(--muted)">${rec.historicoStatus.map(h=>`${esc(h.status.replace(/_/g,' '))}: ${fmtDateTime(h.em)}`).join('<br>')}</p>`:''}
    <div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary">Salvar socorro</button></div></form>`);
  $('#rescueForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target); const data = { ...(rec||{}) };
    for (const f of RESCUE_FIELDS) { let v=fd.get(f.name); if(f.type==='number') v=v===''?null:Number(v); data[f.name]=v; }
    if (data.clienteId) { const c=(await getCol('clients')).find(x=>x.id===data.clienteId); data.clienteNome=c?c.nome:''; }
    if (data.veiculoId) { const v=(await getCol('vehicles')).find(x=>x.id===data.veiculoId);
      data.veiculoNome=v?[v.marca,v.modelo,v.ano,v.placa].filter(Boolean).join(' '):''; }
    data.historicoStatus = data.historicoStatus || [];
    if (!rec || rec.status !== data.status) data.historicoStatus.push({status:data.status, em:new Date().toISOString()});
    try {
      let saved = rec ? await update('rescues', rec.id, data) : await create('rescues', data);
      if (saved.status === 'concluido') saved = await concludeRescue(saved, false);
      closeModal(); toast('Socorro salvo ✔'); render();
    } catch (err) { toast(err.message); }
  };
}
async function concludeRescue(r, announce=true) {
  const total = num(r.valorServico) + num(r.taxaDeslocamento);
  r = { ...r, status:'concluido', concluidoEm:new Date().toISOString(),
    historicoStatus:[...(r.historicoStatus||[]), {status:'concluido', em:new Date().toISOString()}] };
  if (!r.ordemId) {
    const order = await create('orders', { clienteId:r.clienteId||null, clienteNome:r.clienteNome||r.clienteNomeManual||'',
      veiculoId:r.veiculoId||null, veiculoNome:r.veiculoNome||'', tipoAtendimento:'socorro',
      dataAbertura:r.data||todayISO(), dataConclusao:todayISO(), endereco:r.localizacao||'', cidade:r.cidade||'',
      problema:r.problema||'', diagnostico:r.diagnostico||'', itens:[],
      maoObra:num(r.valorServico), taxaDeslocamento:num(r.taxaDeslocamento),
      custosOperacionais:num(r.custos), formaPagamento:r.formaPagamento||'',
      situacaoFinanceira:r.situacaoPagamento||'pendente', status:'concluida', socorroId:r.id,
      total, custoTotal:num(r.custos), lucro:total-num(r.custos),
      margem: total>0 ? (total-num(r.custos))/total*100 : 0, estoqueBaixado:true });
    r.ordemId = order.id;
    await ensureTransaction('os:'+order.id, { tipo:'receita',
      descricao:'Socorro #'+r.numero+' / OS #'+order.numero+' — '+(r.clienteNome||r.clienteNomeManual||''),
      categoria:'Socorro mecânico', clienteId:r.clienteId||null, clienteNome:r.clienteNome||r.clienteNomeManual||'',
      ordemId:order.id, data:todayISO(), dataVencimento:todayISO(),
      dataPagamento:r.situacaoPagamento==='pago'?todayISO():'',
      valor:total, valorPago:r.situacaoPagamento==='pago'?total:0,
      formaPagamento:r.formaPagamento||'', conta:'', status:r.situacaoPagamento||'pendente', observacoes:'' });
  }
  const saved = await update('rescues', r.id, r);
  if (announce) toast('Socorro concluído: OS e financeiro gerados ✔');
  return saved;
}
function wireRescues() {
  wireGeneric('socorros');
  window.__newRescue = () => openRescueForm();
  window.__editRescue = async (id) => openRescueForm((await getCol('rescues')).find(r=>r.id===id));
  window.__advanceRescue = async (id) => {
    const r = (await getCol('rescues')).find(x=>x.id===id);
    const i = RESCUE_STATUS.indexOf(r.status);
    const next = RESCUE_STATUS[Math.min(i+1, RESCUE_STATUS.length-2)];
    if (next === 'concluido') return window.__finishRescue(id);
    await update('rescues', id, { ...r, status:next,
      historicoStatus:[...(r.historicoStatus||[]), {status:next, em:new Date().toISOString()}] });
    toast('Status: '+next.replace(/_/g,' ')); render();
  };
  window.__finishRescue = async (id) => { await concludeRescue((await getCol('rescues')).find(r=>r.id===id)); render(); };
}

/* ---------- Financeiro / contas ---------- */
const TX_FIELDS = [F.sel('tipo','Tipo',['receita','despesa']),F.text('descricao','Descrição',{required:true}),
  F.text('categoria','Categoria'),F.client(),F.date('data','Data (competência)'),
  F.date('dataVencimento','Vencimento'),F.date('dataPagamento','Data do pagamento/recebimento'),
  F.num('valor','Valor (R$)'),F.num('valorPago','Valor já pago/recebido (R$)'),
  F.sel('formaPagamento','Forma de pagamento',['Pix','Dinheiro','Cartão de crédito','Cartão de débito','Transferência','Outra']),
  F.text('conta','Conta financeira'),F.sel('status','Situação',['pendente','parcial','pago','cancelado']),
  F.sel('recorrencia','Recorrência',['nenhuma','mensal','semanal','anual']),F.area('observacoes','Observações')];
MODULES.financeiro = { title:'Financeiro', icon:'💰', col:'transactions', fields:TX_FIELDS,
  defaults:()=>({data:todayISO(),status:'pendente',tipo:'receita'}) };
async function financeView(filterTipo=null) {
  let rows = (await load('transactions')).sort((a,b)=>String(b.data).localeCompare(String(a.data)));
  if (filterTipo) rows = rows.filter(r=>r.tipo===filterTipo && r.status!=='cancelado');
  const paid = t => num(t.valorPago!=null?t.valorPago:(t.status==='pago'?t.valor:0));
  const rec = rows.filter(t=>t.tipo==='receita'), desp = rows.filter(t=>t.tipo==='despesa');
  const saldo = rec.reduce((s,t)=>s+paid(t),0) - desp.reduce((s,t)=>s+paid(t),0);
  const aRec = rec.filter(t=>t.status!=='pago').reduce((s,t)=>s+Math.max(0,num(t.valor)-paid(t)),0);
  const aPag = desp.filter(t=>t.status!=='pago').reduce((s,t)=>s+Math.max(0,num(t.valor)-paid(t)),0);
  // DRE do mês atual
  const mes = todayISO().slice(0,7);
  const recMes = rec.filter(t=>String(t.data||'').startsWith(mes)).reduce((s,t)=>s+num(t.valor),0);
  const despMes = desp.filter(t=>String(t.data||'').startsWith(mes)).reduce((s,t)=>s+num(t.valor),0);
  const orders = await getCol('orders');
  const custosMes = orders.filter(o=>o.status==='concluida'&&String(o.dataConclusao||'').startsWith(mes))
    .reduce((s,o)=>s+num(o.custoTotal),0);
  return `<div class="grid grid-kpi" style="margin-bottom:14px">
      ${kpi('Saldo (caixa)', money(saldo))}${kpi('A receber', money(aRec))}${kpi('A pagar', money(aPag))}
      ${kpi('Receitas recebidas', money(rec.reduce((s,t)=>s+paid(t),0)))}
      ${kpi('Despesas pagas', money(desp.reduce((s,t)=>s+paid(t),0)))}
    </div>
    <div class="card" style="margin-bottom:14px"><h3>DRE gerencial — ${mes.split('-').reverse().join('/')}</h3>
      <table><tbody>
      <tr><td>Receita bruta (competência)</td><td>${money(recMes)}</td></tr>
      <tr><td>Custos diretos dos serviços</td><td>− ${money(custosMes)}</td></tr>
      <tr><td><strong>Lucro bruto</strong></td><td><strong>${money(recMes-custosMes)}</strong></td></tr>
      <tr><td>Despesas operacionais</td><td>− ${money(despMes)}</td></tr>
      <tr><td><strong>Resultado líquido</strong></td>
        <td><strong class="${recMes-custosMes-despMes>=0?'pos':'neg'}">${money(recMes-custosMes-despMes)}</strong>
        ${recMes>0?`· margem ${((recMes-custosMes-despMes)/recMes*100).toFixed(1)}%`:''}</td></tr>
      </tbody></table>
      <p style="color:var(--muted);font-size:.85rem;margin-top:8px">Regime de competência pela data do lançamento.
      Saldo de caixa considera só valores efetivamente pagos/recebidos.</p></div>
    <div class="toolbar"><input id="filter" type="search" placeholder="Filtrar lançamentos...">
      <div class="spacer"></div><button class="btn" id="btnCSV">Exportar CSV</button>
      <button class="btn btn-primary" id="btnNew">+ Novo lançamento</button></div>
    <div class="table-wrap"><table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Tipo</th>
      <th>Valor</th><th>Pago</th><th>Vencimento</th><th>Situação</th><th>Ações</th></tr></thead><tbody id="tbody">
      ${rows.map(r=>`<tr data-search="${esc(JSON.stringify(r).toLowerCase())}">
        <td>${fmtDate(r.data)}</td><td>${esc(r.descricao||'')}<br><small>${esc(r.clienteNome||'')}</small></td>
        <td>${esc(r.categoria||'')}</td>
        <td><span class="pill ${r.tipo==='receita'?'green':'red'}">${r.tipo}</span></td>
        <td>${money(r.valor)}</td><td>${money(paid(r))}</td><td>${fmtDate(r.dataVencimento)}</td>
        <td>${pill(r.status)}${r.dataVencimento&&r.dataVencimento<todayISO()&&r.status!=='pago'?' <span class="pill red">vencido</span>':''}</td>
        <td style="white-space:nowrap">
          ${r.status!=='pago'?`<button class="btn btn-sm" data-baixa="${r.id}">Baixar</button>`:''}
          <button class="btn btn-sm" data-edit="${r.id}">Editar</button>
          <button class="btn btn-sm btn-danger" data-del="${r.id}">Excluir</button></td></tr>`).join('')
        || '<tr><td colspan="9" class="empty">Nenhum lançamento ainda.</td></tr>'}
    </tbody></table></div>
    <script>
      document.getElementById('btnNew').onclick=()=>window.__new();
      document.getElementById('btnCSV').onclick=()=>window.__csv();
      document.getElementById('filter').oninput=e=>{const q=e.target.value.toLowerCase();
        document.querySelectorAll('#tbody tr').forEach(tr=>tr.style.display=!q||tr.dataset.search.includes(q)?'':'none');};
      document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>window.__edit(b.dataset.edit));
      document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>window.__del(b.dataset.del));
      document.querySelectorAll('[data-baixa]').forEach(b=>b.onclick=()=>window.__baixa(b.dataset.baixa));
    <\/script>`;
}
function wireFinance() {
  wireGeneric('financeiro');
  window.__baixa = async (id) => {
    const t = (await getCol('transactions')).find(x=>x.id===id);
    const restante = Math.max(0, num(t.valor) - num(t.valorPago));
    const v = prompt(`Valor da baixa (restante ${money(restante)}):`, restante.toFixed(2).replace('.',','));
    if (v === null) return;
    const valor = num(String(v).replace(',','.'));
    const novoPago = num(t.valorPago) + valor;
    await update('transactions', id, { ...t, valorPago:novoPago,
      status: novoPago >= num(t.valor) ? 'pago' : 'parcial',
      dataPagamento: todayISO() });
    toast('Baixa registrada ✔'); render();
  };
}

/* ---------- Histórico, tarefas (kanban), metas ---------- */
async function historyView() {
  const [orders, rescues, appointments] = await Promise.all(['orders','rescues','appointments'].map(getCol));
  const events = [
    ...orders.map(o=>({d:o.dataConclusao||o.dataAbertura, t:`🧾 OS #${o.numero} — ${o.clienteNome||''} · ${o.veiculoNome||''} · ${money(o.total)}`, s:o.status})),
    ...rescues.map(r=>({d:r.data, t:`🚨 Socorro #${r.numero} — ${r.clienteNome||r.clienteNomeManual||''} · ${r.problema||''}`, s:r.status})),
    ...appointments.map(a=>({d:a.data, t:`📅 Agendamento — ${a.clienteNome||''} · ${a.tipo||''}`, s:a.status}))
  ].sort((a,b)=>String(b.d).localeCompare(String(a.d)));
  return `<div class="toolbar"><input id="filter" type="search" placeholder="Filtrar histórico..."></div>
    <div class="card" id="histList">${events.map(e=>`<p data-search="${esc(e.t.toLowerCase())}" style="padding:8px 0;border-bottom:1px solid var(--border)">
      <strong>${fmtDate(e.d)}</strong> · ${esc(e.t)} ${pill(e.s)}</p>`).join('') || '<p class="empty">Nenhum atendimento ainda.</p>'}</div>
    <script>document.getElementById('filter').oninput=e=>{const q=e.target.value.toLowerCase();
      document.querySelectorAll('#histList p').forEach(p=>p.style.display=!q||p.dataset.search.includes(q)?'':'none');};<\/script>`;
}
async function tasksView() {
  const rows = await load('tasks');
  const cols = [['pendente','📋 Pendentes'],['em_andamento','🔄 Em andamento'],['concluida','✅ Concluídas']];
  return `<div class="toolbar"><div class="spacer"></div>
    <button class="btn btn-primary" id="btnNew">+ Nova tarefa</button></div>
  <div class="kanban">${cols.map(([status,label])=>`<div class="kanban-col"><h4>${label}</h4>
    ${rows.filter(r=>r.status===status).map(r=>`<div class="kanban-card">
      <strong>${esc(r.titulo)}</strong><br><small>${esc(r.categoria||'')} · prazo ${fmtDate(r.prazo)} · ${esc(r.prioridade||'')}</small>
      ${r.checklist?`<br><small>${esc(r.checklist).replace(/\n/g,'<br>')}</small>`:''}
      <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">
        ${status!=='concluida'?`<button class="btn btn-sm" data-advance="${r.id}">▶ Avançar</button>`:''}
        <button class="btn btn-sm" data-edit="${r.id}">Editar</button>
        <button class="btn btn-sm btn-danger" data-del="${r.id}">Excluir</button></div></div>`).join('')
      || '<p style="color:var(--muted)">—</p>'}</div>`).join('')}</div>
  <script>
    document.getElementById('btnNew').onclick=()=>window.__new();
    document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>window.__edit(b.dataset.edit));
    document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>window.__del(b.dataset.del));
    document.querySelectorAll('[data-advance]').forEach(b=>b.onclick=()=>window.__advanceTask(b.dataset.advance));
  <\/script>`;
}
function wireTasks() {
  wireGeneric('tarefas');
  window.__advanceTask = async (id) => {
    const t = (await getCol('tasks')).find(x=>x.id===id);
    const next = t.status === 'pendente' ? 'em_andamento' : 'concluida';
    await update('tasks', id, { ...t, status:next, concluidaEm: next==='concluida'?new Date().toISOString():t.concluidaEm });
    render();
  };
}
async function goalsView() {
  const [goals, dash] = await Promise.all([load('goals'), api('/api/dashboard?from='+todayISO().slice(0,8)+'01&to='+todayISO())]);
  const atual = (g) => ({
    faturamento: dash.receitaMes, lucro: dash.resultadoLiquido, servicos: dash.servicosRealizados,
    socorros: dash.socorrosRealizados, novos_clientes: dash.clientesNovos,
    ticket_medio: dash.ticketMedio, reducao_despesas: dash.despPeriodo
  }[g.tipo] ?? num(g.valorAtualManual));
  return `<div class="toolbar"><div class="spacer"></div>
    <button class="btn btn-primary" id="btnNew">+ Nova meta</button></div>
  <div class="grid grid-2">${goals.map(g=>{ const a=atual(g), alvo=num(g.valorAlvo);
    const pct = alvo>0 ? Math.min(100, a/alvo*100) : 0;
    return `<div class="card"><h3>🎯 ${esc(g.nome)}</h3>
      <p>${esc(g.tipo.replace(/_/g,' '))} · ${esc(g.periodo||'')} · prazo ${fmtDate(g.prazo)}</p>
      <div class="progress" style="margin:12px 0"><div style="width:${pct}%"></div></div>
      <p><strong>${['faturamento','lucro','ticket_medio','reserva','ferramentas','reducao_despesas'].includes(g.tipo)?money(a):a}</strong>
      de ${['faturamento','lucro','ticket_medio','reserva','ferramentas','reducao_despesas'].includes(g.tipo)?money(alvo):alvo}
      · ${pct.toFixed(0)}% · faltam ${['faturamento','lucro','ticket_medio','reserva','ferramentas','reducao_despesas'].includes(g.tipo)?money(Math.max(0,alvo-a)):Math.max(0,alvo-a)}</p>
      <div style="margin-top:10px;display:flex;gap:6px">
        <button class="btn btn-sm" data-edit="${g.id}">Editar</button>
        <button class="btn btn-sm btn-danger" data-del="${g.id}">Excluir</button></div></div>`;}).join('')
    || '<div class="card empty">Nenhuma meta cadastrada. Crie a primeira!</div>'}</div>
  <script>
    document.getElementById('btnNew').onclick=()=>window.__new();
    document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>window.__edit(b.dataset.edit));
    document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>window.__del(b.dataset.del));
  <\/script>`;
}

/* ---------- Relatórios e fechamentos ---------- */
async function reportsView() {
  const from = todayISO().slice(0,8)+'01', to = todayISO();
  const d = await api(`/api/dashboard?from=${from}&to=${to}`);
  const [orders, quotes, tx, trips, stock, clients] = await Promise.all(
    ['orders','quotes','transactions','trips','stock','clients'].map(getCol));
  const concluidas = orders.filter(o=>o.status==='concluida');
  const lucroServicos = concluidas.reduce((s,o)=>s+num(o.lucro),0);
  return `<div class="toolbar"><strong>Relatórios do mês atual</strong><div class="spacer"></div>
    <button class="btn" onclick="window.print()">🖨 Imprimir / PDF</button></div>
  <div class="grid grid-kpi">
    ${kpi('Faturamento (mês)', money(d.receitaMes))}
    ${kpi('Despesas (mês)', money(d.despPeriodo))}
    ${kpi('Resultado líquido', money(d.resultadoLiquido), 'margem '+d.margem.toFixed(1)+'%')}
    ${kpi('Lucro das OS concluídas', money(lucroServicos))}
    ${kpi('Ticket médio', money(d.ticketMedio))}
    ${kpi('Conversão de orçamentos', d.conversao.toFixed(0)+'%', quotes.length+' orçamentos no total')}
    ${kpi('Inadimplência (a receber vencido)', money(tx.filter(t=>t.tipo==='receita'&&t.status!=='pago'&&t.dataVencimento&&t.dataVencimento<todayISO())
      .reduce((s,t)=>s+Math.max(0,num(t.valor)-num(t.valorPago)),0)))}
    ${kpi('Km / combustível', num(d.km).toLocaleString('pt-BR')+' km', money(d.combustivel))}
    ${kpi('Valor do estoque', money(stock.reduce((s,r)=>s+num(r.quantidade)*num(r.custoAquisicao),0)))}
    ${kpi('Clientes', clients.length)}
  </div>
  <div class="card" style="margin-top:14px"><h3>Exportar dados (CSV — abre no Excel)</h3>
    <div style="display:flex;flex-wrap:wrap;gap:8px">
      ${[['orders','Ordens de serviço'],['quotes','Orçamentos'],['transactions','Financeiro'],['clients','Clientes'],
         ['vehicles','Veículos'],['rescues','Socorros'],['contracts','Contratos'],['stock','Estoque'],['trips','Deslocamentos']]
        .map(([c,l])=>`<button class="btn btn-sm" data-csv="${c}">${l}</button>`).join('')}
    </div></div>
  <div class="card" style="margin-top:14px"><h3>Fechamento do dia / mês</h3>
    <p>Serviços concluídos hoje: <strong>${orders.filter(o=>o.dataConclusao===todayISO()).length}</strong> ·
    Recebido hoje: <strong>${money(d.receitaDia)}</strong> · Saldo geral: <strong>${money(d.saldo)}</strong></p>
    <button class="btn" id="btnClosing" style="margin-top:10px">Salvar fechamento de hoje</button>
    <div id="closings" style="margin-top:10px"></div></div>
  <script>
    document.querySelectorAll('[data-csv]').forEach(b=>b.onclick=async()=>{
      const rows=await (await fetch('/api/'+b.dataset.csv)).json(); window.__csvRows(b.dataset.csv,rows);});
    document.getElementById('btnClosing').onclick=()=>window.__closing();
    window.__loadClosings();
  <\/script>`;
}
function wireReports() {
  window.__csvRows = (name, rows) => downloadCSV(name+'.csv', rows);
  window.__closing = async () => {
    const d = await api('/api/dashboard?from='+todayISO()+'&to='+todayISO());
    await create('closings', { data:todayISO(), receitaDia:d.receitaDia, despPeriodo:d.despPeriodo,
      saldo:d.saldo, servicos:d.servicosRealizados, socorros:d.socorrosRealizados });
    toast('Fechamento salvo ✔'); window.__loadClosings();
  };
  window.__loadClosings = async () => {
    const rows = await load('closings');
    const el = document.getElementById('closings'); if (!el) return;
    el.innerHTML = rows.slice().reverse().map(c=>`<p>📅 ${fmtDate(c.data)} · recebido ${money(c.receitaDia)}
      · despesas ${money(c.despPeriodo)} · saldo ${money(c.saldo)} · ${c.servicos} serviço(s), ${c.socorros} socorro(s)</p>`).join('')
      || '<p style="color:var(--muted)">Nenhum fechamento salvo ainda.</p>';
  };
}

/* ---------- Documentos imprimíveis ---------- */
function printDocument(kind, r) {
  if (!r) return;
  const titulo = kind==='os' ? 'ORDEM DE SERVIÇO Nº '+(r.numero||'')
    : kind==='orcamento' ? 'ORÇAMENTO Nº '+(r.numero||'') : 'RECIBO';
  const itens = (r.itens||[]).map(i=>`<tr><td>${esc(i.descricao)}</td><td>${esc(i.tipo)}</td>
    <td>${num(i.quantidade)}</td><td>${money(i.valor)}</td><td>${money(num(i.quantidade)*num(i.valor))}</td></tr>`).join('');
  $('#content').innerHTML = `<div class="toolbar no-print">
      <button class="btn" onclick="render()">← Voltar</button><div class="spacer"></div>
      ${r.clienteWhatsapp?`<a class="btn" target="_blank" href="https://wa.me/55${digits(r.clienteWhatsapp)}?text=${encodeURIComponent('Olá! Segue o documento da '+settings.empresa+': '+titulo+' — total '+money(r.total))}">Enviar resumo no WhatsApp</a>`:''}
      <button class="btn btn-primary" onclick="window.print()">🖨 Imprimir / salvar PDF</button></div>
    <div class="doc">
      <div class="doc-head"><img src="/logo.png" alt="Logo">
        <div><h1>${esc(settings.empresa)}</h1>
        <p>Socorro mecânico 24 horas · Mecânica a domicílio<br>
        WhatsApp ${esc(settings.whatsapp)} · ${esc(settings.instagram)}<br>
        ${esc(settings.cidades)} · ${esc(settings.site)}</p></div></div>
      <h2>${titulo}</h2>
      <p>Data: ${fmtDate(r.dataAbertura||r.data)} ${r.validade?'· Validade: '+fmtDate(r.validade):''}</p>
      <p><strong>Cliente:</strong> ${esc(r.clienteNome||'—')}<br>
      <strong>Veículo:</strong> ${esc(r.veiculoNome||'—')}${r.quilometragem?' · '+num(r.quilometragem).toLocaleString('pt-BR')+' km':''}<br>
      ${r.endereco?`<strong>Local:</strong> ${esc(r.endereco)} ${esc(r.cidade||'')}<br>`:''}
      ${r.problema?`<strong>Problema relatado:</strong> ${esc(r.problema)}<br>`:''}
      ${r.diagnostico?`<strong>Diagnóstico:</strong> ${esc(r.diagnostico)}<br>`:''}
      ${r.descricao?`<strong>Descrição:</strong> ${esc(r.descricao)}<br>`:''}</p>
      ${itens?`<table style="margin-top:14px"><thead><tr><th>Descrição</th><th>Tipo</th><th>Qtd</th><th>Valor un.</th><th>Subtotal</th></tr></thead>
        <tbody>${itens}</tbody></table>`:''}
      <table style="margin-top:14px"><tbody>
        ${num(r.maoObra)?`<tr><td>Mão de obra</td><td>${money(r.maoObra)}</td></tr>`:''}
        ${num(r.taxaDeslocamento)?`<tr><td>Deslocamento</td><td>${money(r.taxaDeslocamento)}</td></tr>`:''}
        ${num(r.acrescimos)?`<tr><td>Acréscimos</td><td>${money(r.acrescimos)}</td></tr>`:''}
        ${num(r.descontos)?`<tr><td>Descontos</td><td>− ${money(r.descontos)}</td></tr>`:''}
      </tbody></table>
      <p class="total">TOTAL: ${money(r.total)}</p>
      ${r.condicoesPagamento?`<p>Condições de pagamento: ${esc(r.condicoesPagamento)}</p>`:''}
      ${r.formaPagamento?`<p>Forma de pagamento: ${esc(r.formaPagamento)} · Situação: ${esc(r.situacaoFinanceira||'')}</p>`:''}
      ${r.garantia?`<p>Garantia: ${esc(r.garantia)}</p>`:''}
      ${r.observacoes?`<p>Observações: ${esc(r.observacoes)}</p>`:''}
      <div style="display:flex;gap:40px;margin-top:48px">
        <div style="flex:1;border-top:1px solid #999;padding-top:6px">Assinatura da empresa</div>
        <div style="flex:1;border-top:1px solid #999;padding-top:6px">Aceite do cliente</div>
      </div>
      <p style="margin-top:20px;color:#777;font-size:.8rem">Documento interno da ${esc(settings.empresa)} — não é nota fiscal.</p>
    </div>`;
  window.scrollTo(0,0);
}
async function documentsView() {
  const [orders, quotes, contracts] = await Promise.all(['orders','quotes','contracts'].map(getCol));
  return `<div class="grid grid-2">
    <div class="card"><h3>🧾 Ordens de serviço</h3>
      ${orders.slice().reverse().map(o=>`<p style="padding:6px 0;border-bottom:1px solid var(--border)">
        OS #${o.numero} · ${esc(o.clienteNome||'')} · ${money(o.total)}
        <button class="btn btn-sm" data-doc-os="${o.id}">Abrir / imprimir</button></p>`).join('')||'<p class="empty">Nenhuma OS.</p>'}</div>
    <div class="card"><h3>📋 Orçamentos</h3>
      ${quotes.slice().reverse().map(q=>`<p style="padding:6px 0;border-bottom:1px solid var(--border)">
        #${q.numero} · ${esc(q.clienteNome||'')} · ${money(q.total)}
        <button class="btn btn-sm" data-doc-quote="${q.id}">Abrir / imprimir</button></p>`).join('')||'<p class="empty">Nenhum orçamento.</p>'}</div>
  </div>
  <div class="card" style="margin-top:14px"><h3>📝 Contratos</h3>
    ${contracts.slice().reverse().map(c=>`<p style="padding:6px 0;border-bottom:1px solid var(--border)">
      Contrato #${c.numero} · ${esc(c.clienteNome||'')} · ${money(c.valor)} · ${pill(c.status)}
      <button class="btn btn-sm" data-doc-contract="${c.id}">Abrir / imprimir</button></p>`).join('')||'<p class="empty">Nenhum contrato.</p>'}</div>
  <div class="card" style="margin-top:14px"><h3>Modelos</h3>
    <p>Recibos, termos de garantia, autorização de serviço e checklists podem ser gerados a partir de uma OS
    (botão Imprimir) — o documento sai com a logo e os dados da empresa, pronto para salvar em PDF ou compartilhar.</p></div>
  <script>
    document.querySelectorAll('[data-doc-os]').forEach(b=>b.onclick=()=>window.__printOrder(b.dataset.docOs));
    document.querySelectorAll('[data-doc-quote]').forEach(b=>b.onclick=()=>window.__printQuote(b.dataset.docQuote));
    document.querySelectorAll('[data-doc-contract]').forEach(b=>b.onclick=()=>window.__printContract(b.dataset.docContract));
  <\/script>`;
}

/* ---------- Notificações / configurações / backup ---------- */
async function notificationsView() {
  const list = await api('/api/notifications');
  return list.length ? list.map(n=>`<div class="notif" onclick="location.hash='#${n.ref}'">🔔 ${esc(n.texto)}</div>`).join('')
    : '<div class="card empty">Nenhum alerta no momento. Tudo em dia! ✅</div>';
}
async function settingsView() {
  const s = settings;
  const field = (name,label,type='text') => `<div><label>${label}</label>
    <input name="${name}" type="${type}" step="0.01" value="${esc(s[name] ?? '')}"></div>`;
  return `<form id="settingsForm"><div class="card"><h3>Dados da empresa</h3>
    <div class="form-grid">
      ${field('empresa','Nome da empresa')}${field('whatsapp','WhatsApp')}
      ${field('instagram','Instagram')}${field('site','Site')}${field('cidades','Cidades atendidas')}
      ${field('custoKm','Custo operacional por km (R$)','number')}
      ${field('consumoMedio','Consumo médio do veículo (km/l)','number')}
      ${field('precoCombustivel','Preço do combustível (R$/l)','number')}
      <div class="full"><label>Garantia padrão (texto das OS)</label>
        <textarea name="garantiaPadrao" rows="2">${esc(s.garantiaPadrao||'')}</textarea></div>
    </div>
    <div class="modal-actions"><button class="btn btn-primary">Salvar configurações</button></div></div></form>
  <div class="card" style="margin-top:14px"><h3>💾 Backup dos dados</h3>
    <p style="color:var(--muted);margin-bottom:12px">Baixe uma cópia completa (JSON) de todos os registros.
    Guarde em local seguro e faça isso toda semana. Para restaurar, importe o arquivo — ele substitui os dados atuais.</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="btn btn-primary" id="btnBackup">⬇ Baixar backup</button>
      <label class="btn" style="cursor:pointer">⬆ Importar backup
        <input type="file" id="importFile" accept=".json" class="hidden"></label>
    </div></div>
  <div class="card" style="margin-top:14px"><h3>🔐 Acesso</h3>
    <p style="color:var(--muted)">O login é único (administrador) e a senha é definida pela variável
    <code>ADMIN_PASSWORD</code> na hospedagem. Para trocar, altere a variável e reinicie o serviço.</p></div>
  <script>
    document.getElementById('settingsForm').onsubmit=async(e)=>{e.preventDefault();
      const fd=new FormData(e.target); const data={};
      for(const [k,v] of fd.entries()) data[k]=['custoKm','consumoMedio','precoCombustivel'].includes(k)?num(v):v;
      window.__saveSettings(data);};
    document.getElementById('btnBackup').onclick=()=>window.__backup();
    document.getElementById('importFile').onchange=e=>window.__import(e.target.files[0]);
  <\/script>`;
}
function wireSettings() {
  window.__saveSettings = async (data) => {
    settings = await api('/api/settings', { method:'PUT', body:data });
    toast('Configurações salvas ✔');
  };
  window.__backup = async () => {
    const data = await api('/api/backup');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)], {type:'application/json'}));
    a.download = 'backup-gestao053-' + todayISO() + '.json'; a.click();
    toast('Backup baixado ✔');
  };
  window.__import = async (file) => {
    if (!file) return;
    if (!confirm('Importar substitui TODOS os dados atuais. Continuar?')) return;
    try {
      const data = JSON.parse(await file.text());
      await api('/api/import', { method:'POST', body:data });
      cache = {}; settings = await api('/api/settings');
      toast('Backup importado ✔'); render();
    } catch (e) { toast('Erro: ' + e.message); }
  };
}

/* ---------- navegação ---------- */
const MENU = [
  ['dashboard','📊','Dashboard'], ['agenda','📅','Agenda'], ['socorros','🚨','Socorros'],
  ['ordens','🧾','Ordens de Serviço'], ['orcamentos','📋','Orçamentos'], ['contratos','📝','Contratos'],
  ['clientes','👥','Clientes'],
  ['veiculos','🚗','Veículos'], ['historico','🕘','Histórico'], ['financeiro','💰','Financeiro'],
  ['receber','📥','Contas a Receber'], ['pagar','📤','Contas a Pagar'], ['estoque','📦','Estoque'],
  ['ferramentas','🧰','Ferramentas'], ['fornecedores','🏭','Fornecedores'],
  ['deslocamentos','🛣️','Deslocamentos'], ['catalogo','🔧','Catálogo de Serviços'],
  ['tarefas','✅','Tarefas'], ['metas','🎯','Metas'], ['relatorios','📈','Relatórios'],
  ['documentos','📄','Documentos'], ['notificacoes','🔔','Notificações'], ['configuracoes','⚙️','Configurações']
];
const TITLES = Object.fromEntries(MENU.map(m=>[m[0],m[2]]));
async function render() {
  const view = (location.hash.replace('#','').split('?')[0]) || 'dashboard';
  currentView = view;
  $('#pageTitle').textContent = TITLES[view] || 'Gestão 053';
  document.querySelectorAll('#menu a').forEach(a =>
    a.classList.toggle('active', a.getAttribute('href') === '#'+view));
  $('#sidebar').classList.remove('open'); $('#overlay').classList.add('hidden');
  const content = $('#content');
  content.innerHTML = '<p class="empty">Carregando...</p>';
  try {
    let html = '';
    switch (view) {
      case 'dashboard': html = await dashboardView(); break;
      case 'agenda': html = await agendaView(); wireAgenda(); break;
      case 'socorros': html = await rescuesView(); wireRescues(); break;
      case 'ordens': html = await ordersView(); wireOrders(); break;
      case 'orcamentos': html = await quotesView(); wireQuotes(); break;
      case 'contratos': html = await contractsView(); wireContracts(); break;
      case 'historico': html = await historyView(); break;
      case 'financeiro': html = await financeView(); wireFinance(); break;
      case 'receber': html = await financeView('receita'); wireFinance(); break;
      case 'pagar': html = await financeView('despesa'); wireFinance(); break;
      case 'tarefas': html = await tasksView(); wireTasks(); break;
      case 'metas': html = await goalsView(); wireGeneric('metas'); break;
      case 'relatorios': html = await reportsView(); wireReports(); break;
      case 'documentos': html = await documentsView(); wireOrders(); wireQuotes(); wireContracts(); break;
      case 'notificacoes': html = await notificationsView(); break;
      case 'configuracoes': html = await settingsView(); wireSettings(); break;
      default:
        if (MODULES[view]) { html = await genericView(view); wireGeneric(view); }
        else html = await dashboardView();
    }
    content.innerHTML = html;
    // executa scripts inline das views
    content.querySelectorAll('script').forEach(old => {
      const s = document.createElement('script'); s.textContent = old.textContent;
      old.replaceWith(s);
    });
    refreshNotifications();
  } catch (e) {
    content.innerHTML = `<div class="card empty">Erro ao carregar: ${esc(e.message)}</div>`;
  }
  window.scrollTo(0,0);
}
async function refreshNotifications() {
  try {
    const list = await api('/api/notifications');
    const badge = $('#notifBadge');
    badge.textContent = list.length;
    badge.classList.toggle('hidden', list.length === 0);
  } catch {}
}
function showLogin() {
  $('#login').classList.remove('hidden'); $('#app').classList.add('hidden');
}
async function showApp() {
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  settings = await api('/api/settings');
  $('#menu').innerHTML = MENU.map(([v,icon,label]) =>
    `<a href="#${v}">${icon} <span>${label}</span></a>`).join('');
  render();
}
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const r = await api('/api/login', { method:'POST', body:{ password: $('#loginPassword').value } }); if (r.token) localStorage.setItem('g053token', r.token);
    $('#loginError').textContent = '';
    showApp();
  } catch (err) { $('#loginError').textContent = err.message; }
};
$('#btnLogout').onclick = async () => { await api('/api/logout', {method:'POST'}); localStorage.removeItem('g053token'); showLogin(); };
$('#btnNovoSocorro').onclick = () => { location.hash = '#socorros';
  setTimeout(() => window.__newRescue && window.__newRescue(), 350); };
$('#btnNotifications').onclick = () => { location.hash = '#notificacoes'; };
$('#btnMenu').onclick = () => {
  if (window.innerWidth <= 860) {
    $('#sidebar').classList.toggle('open');
    $('#overlay').classList.toggle('hidden', !$('#sidebar').classList.contains('open'));
  } else $('#sidebar').classList.toggle('collapsed');
};
$('#overlay').onclick = () => { $('#sidebar').classList.remove('open'); $('#overlay').classList.add('hidden'); };
$('#btnTheme').onclick = () => {
  const light = document.body.classList.toggle('light');
  localStorage.setItem('g053-theme', light ? 'light' : 'dark');
  $('#btnTheme').textContent = light ? '🌙 Modo escuro' : '☀️ Modo claro';
};
if (localStorage.getItem('g053-theme') === 'light') {
  document.body.classList.add('light'); $('#btnTheme').textContent = '🌙 Modo escuro';
}
let searchTimer;
$('#globalSearch').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  const q = e.target.value.trim();
  const box = $('#searchResults');
  if (q.length < 2) { box.classList.add('hidden'); return; }
  searchTimer = setTimeout(async () => {
    const results = await api('/api/search?q=' + encodeURIComponent(q));
    const viewOf = {clients:'clientes',vehicles:'veiculos',orders:'ordens',quotes:'orcamentos',contracts:'contratos',
      rescues:'socorros',appointments:'agenda',transactions:'financeiro',stock:'estoque',
      tools:'ferramentas',suppliers:'fornecedores',trips:'deslocamentos',services:'catalogo',
      tasks:'tarefas',goals:'metas'};
    box.innerHTML = results.length ? results.map(r => {
      const rec = r.record;
      const label = rec.nome || rec.clienteNome || rec.descricao || rec.titulo ||
        [rec.marca,rec.modelo,rec.placa].filter(Boolean).join(' ') || r.collection;
      return `<div data-view="${viewOf[r.collection]||'dashboard'}">
        <strong>${esc(TITLES[viewOf[r.collection]]||r.collection)}</strong> · ${esc(label)}</div>`;
    }).join('') : '<div>Nada encontrado.</div>';
    box.classList.remove('hidden');
    box.querySelectorAll('[data-view]').forEach(d => d.onclick = () => {
      location.hash = '#' + d.dataset.view; box.classList.add('hidden'); e.target.value='';
    });
  }, 300);
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('.searchbox')) $('#searchResults').classList.add('hidden');
});
window.addEventListener('hashchange', render);
(async () => {
  const me = await fetch('/api/me').then(r => r.json()).catch(() => ({authed:false}));
  if (me.authed) showApp(); else showLogin();
})();

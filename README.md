# GESTÃO 053 — Socorro Mecânico 24 Horas 053

Sistema empresarial completo (ERP) da Socorro Mecânico 24 Horas 053, feito para
hospedagem gratuita fora do Muse, acessível do celular e do notebook pelo navegador
(pode ser adicionado à tela inicial como app/PWA).

**Stack:** Node.js puro (zero dependências) + SQLite nativo do Node (`node:sqlite`).
Não precisa `npm install`. Requer Node **22.5 ou mais novo** (recomendado 24).

## Como rodar localmente

```bash
cd gestao-053
ADMIN_PASSWORD="sua-senha-forte" npm start
# abra http://localhost:3000
```

## Variáveis de ambiente

| Variável | Obrigatória | Descrição |
|---|---|---|
| `ADMIN_PASSWORD` | **Sim, em produção** | Senha única de acesso (administrador). Padrão de desenvolvimento: `gestao053` — **troque antes de publicar**. |
| `SESSION_SECRET` | Recomendada | Segredo que assina o cookie de sessão. Se não definir, deriva da senha. |
| `PORT` | Não | Porta do servidor (a hospedagem define sozinha). Padrão: 3000. |
| `DATA_DIR` | Não | Pasta do banco SQLite. Padrão: `./data`. |

## Deploy gratuito no Render (recomendado)

1. Crie uma conta gratuita em https://render.com (pode entrar com GitHub).
2. Suba esta pasta para um repositório no GitHub (ou use "Public Git repository").
3. No Render: **New → Web Service**, conecte o repositório.
   - Runtime: **Node**
   - Build command: `echo ok` (não há build nem dependências)
   - Start command: `npm start`
   - Plano: **Free**
4. Em **Environment**, adicione:
   - `ADMIN_PASSWORD` = uma senha forte (só você sabe)
   - `SESSION_SECRET` = um texto longo e aleatório
5. Deploy. O endereço fica tipo `https://gestao-053.onrender.com`.

O arquivo `render.yaml` já vem pronto para o Render detectar as configurações
(Blueprint), faltando só preencher a `ADMIN_PASSWORD`.

### ⚠️ Atenção — persistência no plano gratuito

No plano free do Render, o disco é **temporário**: a cada novo deploy ou reinício
prolongado, o arquivo do banco pode ser apagado. Por isso:

- **Faça backup toda semana** (Configurações → Baixar backup) e guarde o JSON.
- Se um dia quiser persistência garantida sem backup manual, as opções são:
  disco persistente pago do Render, ou migrar o banco para um Postgres gratuito
  (ex.: Neon/Supabase) — mudança de código moderada, avise o desenvolvedor.

No plano free o serviço também "dorme" após ~15 min sem uso: a primeira abertura
do dia pode demorar ~30–60 segundos. Depois fica rápido.

Alternativas gratuitas semelhantes: Railway (crédito mensal), Fly.io, Koyeb —
todos rodam com `npm start` e a variável `PORT` automática.

## Uso no celular como app

Abra o endereço no navegador do celular → menu do navegador →
**"Adicionar à tela inicial"**. Vira um ícone de app (PWA) em tela cheia.

## Módulos

Dashboard (indicadores e gráficos dos registros reais, filtro de período) · Agenda
(calendário mensal + próximos, conflitos, WhatsApp/Maps) · Socorros (botão NOVO
SOCORRO, fluxo de status com horários, concluir gera OS + financeiro sem duplicar) ·
Ordens de Serviço (numeração automática, itens serviços/peças, lucro/margem,
imprimir/PDF, baixa de estoque ao concluir) · Orçamentos (converter em OS ou
agendamento em 1 clique, imprimir) · **Contratos** (criar contrato de
conserto/socorro/manutenção para um cliente e veículo, botão *Enviar pelo
WhatsApp* abre a conversa do cliente com mensagem pronta e link público
`/contrato/<token>`; o cliente lê e assina digitalmente desenhando a assinatura
e confirmando nome + aceite; ficam registrados data/hora, IP e navegador, e o
contrato assinado pode ser impresso/salvo em PDF) · Clientes (CRM com ficha completa) · Veículos
(histórico/linha do tempo) · Histórico · Financeiro (receitas/despesas, fluxo de
caixa, DRE gerencial do mês) · Contas a Receber/Pagar (baixas parciais, vencidos) ·
Estoque (alerta de mínimo, valor em estoque) · Ferramentas · Fornecedores ·
Deslocamentos (custo de combustível e custo/km configurável, Maps/Waze) ·
Catálogo de Serviços (22 serviços reais pré-cadastrados **sem preço**) + calculadora
de preço · Tarefas (Kanban) · Metas (progresso automático) · Relatórios (exportar
CSV/Excel, fechamento do dia) · Documentos imprimíveis com a logo · Pesquisa global ·
Notificações (alertas calculados) · Configurações + backup/importação JSON.

O sistema começa **vazio** (sem dados fictícios): só o catálogo de serviços reais
sem valores e os dados da empresa nas configurações.

## Backup e restauração

- **Backup:** Configurações → *Baixar backup* (JSON completo).
- **Restaurar:** Configurações → *Importar backup* (substitui todos os dados atuais).

## Segurança

- Login único de administrador com cookie de sessão assinado (HttpOnly, 30 dias).
- Todas as rotas de dados exigem autenticação; a senha nunca fica no código.
- A única página pública é a do contrato (`/contrato/<token>`), com token
  aleatório longo (32 bytes) por contrato: quem tem o link vê só aquele
  contrato, sem acesso a nenhum outro dado. Contrato assinado não pode ser
  assinado de novo nem ter a assinatura alterada pelo painel.
- O envio ao cliente é via link `wa.me` com a mensagem pronta (você revisa e
  aperta enviar no WhatsApp) — não é a API automática paga do WhatsApp Business.
- Não compartilhe o endereço + senha com terceiros. Para equipe com permissões
  separadas (mecânico/financeiro), é uma evolução futura.

## Estrutura

```
gestao-053/
├── server.js          # servidor HTTP + API REST + SQLite + dashboard/alertas
├── package.json       # npm start (zero dependências)
├── render.yaml        # configuração pronta do Render
├── public/
│   ├── index.html     # casca da SPA + tela de login
│   ├── styles.css     # identidade preto/grafite/laranja, claro/escuro, mobile
│   ├── app.js         # todos os módulos e telas
│   ├── logo.png       # logo original da empresa
│   └── manifest.webmanifest  # PWA (instalar na tela inicial)
└── data/              # banco SQLite (criado ao rodar; fora do Git)
```

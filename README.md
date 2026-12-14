# FIBRALTEX — Gestão de Confecção

Sistema multiusuário de gestão para confecções: estoque de insumos, catálogo de
produtos, cadastro de operações, equipe, ordens de produção, apontamento de
chão de fábrica e relatórios.

**Arquitetura**

- **Front-end**: React 19 + Vite + Tailwind CSS 4 + Motion (build estático).
- **API**: uma única Vercel Serverless Function catch-all
  (`api/[...path].ts`, TypeScript) com roteamento interno de todas as
  rotas `/api/*` — consolidação necessária pelo limite de functions do
  plano Hobby. Cada requisição valida o JWT do Supabase
  (`Authorization: Bearer <access_token>`) e o `user_id` vem
  exclusivamente do token.
- **Banco/Auth**: Supabase (Postgres + Auth). Tabelas com `user_id` e Row Level
  Security por `auth.uid()` — cada cliente só enxerga os próprios dados.
  As functions usam a service role (só no servidor) e filtram sempre por
  `user_id`, inclusive conferindo a posse de registros referenciados.

## Deploy (Supabase + Vercel)

### 1. Criar o projeto no Supabase

1. Acesse [supabase.com](https://supabase.com) e crie um projeto novo.
2. Em **SQL Editor**, cole e execute o conteúdo de
   [`supabase/migrations/001_schema.sql`](supabase/migrations/001_schema.sql)
   (cria as tabelas, índices, RLS e policies).
3. Em **Authentication > Providers**, deixe **Email** habilitado.
   Se quiser cadastro sem confirmação por e-mail, desative
   *Confirm email* em **Authentication > Sign In / Providers > Email**.
4. Em **Project Settings > API**, copie:
   - **Project URL**
   - **anon public key**
   - **service_role key** (secreta!)

### 2. Publicar na Vercel

1. Importe este repositório na [Vercel](https://vercel.com/new)
   (framework detectado automaticamente: **Vite**).
2. Em **Settings > Environment Variables**, cadastre:

   | Variável | Valor |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Project URL do Supabase |
   | `VITE_SUPABASE_ANON_KEY` | anon public key |
   | `SUPABASE_URL` | Project URL do Supabase |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key (secreta) |

3. Faça o deploy. As rotas `/api/*` sobem como uma única Serverless
   Function catch-all e o restante é servido como SPA (ver `vercel.json`,
   que também aplica os headers de segurança).
4. No Supabase, em **Authentication > URL Configuration**, adicione a URL do
   site na Vercel em **Site URL** e **Redirect URLs** (para os e-mails de
   confirmação/recuperação funcionarem).

### 3. Desenvolvimento local

```bash
npm install
cp .env.example .env.local   # preencha com as chaves do seu projeto Supabase
npx vercel dev               # front + functions em http://localhost:3000
```

> `npm run dev` sobe só o front (Vite); as chamadas `/api/*` precisam do
> `vercel dev` para funcionar localmente.

## App instalável (PWA)

O FIBRALTEX é um PWA: no Android/Chrome aparece o botão **Instalar app**
na barra lateral (prompt nativo de instalação); no iPhone/iPad, o botão
mostra a instrução *Compartilhar → Adicionar à Tela de Início*. Depois de
instalado, abre em tela cheia com ícone próprio, como um app.

- `public/manifest.webmanifest` + ícones em `public/icons/`.
- `public/sw.js`: service worker que cacheia só o app shell
  (stale-while-revalidate). Nunca cacheia `/api/` nem autenticação.
- Registrado em `src/main.tsx` apenas em produção.

## Assinatura (paywall)

Base agnóstica de provedor para vender o acesso:

1. Rode [`supabase/migrations/002_subscriptions.sql`](supabase/migrations/002_subscriptions.sql)
   no SQL Editor (tabela `subscriptions` com RLS de leitura; escrita só
   via service role).
2. Todo usuário novo ganha **7 dias de teste** automaticamente na
   primeira chamada a `GET /api/subscription`. Durante o teste, um
   banner mostra os dias restantes; ao terminar sem assinatura ativa,
   o app mostra a tela de assinatura (paywall).
3. Configure o checkout nas variáveis de ambiente da Vercel:
   `VITE_CHECKOUT_URL` (link de pagamento, ex.: Hotmart) e
   `VITE_PLAN_PRICE_LABEL` (ex.: `R$ 49,90/mês`). Sem o link, o botão
   aparece como "Assinatura em breve".
4. Para liberar quem pagou, o webhook do provedor deve atualizar a
   linha em `subscriptions` (`status = 'active'`,
   `current_period_end`, `provider`, `provider_customer_id`,
   `provider_subscription_id`) usando a service role no servidor —
   para a Hotmart, já implementado (ver abaixo).

### Webhook da Hotmart

`POST /api/webhooks/hotmart` ativa/cancela a assinatura conforme os
eventos da Hotmart. Para configurar:

1. Na Vercel, cadastre a variável secreta `HOTMART_HOTTOK` com o
   Hottok gerado pela Hotmart (o webhook valida o header
   `x-hotmart-hottok` contra ela; sem a variável, responde `500`).
2. No painel da Hotmart (Ferramentas > Webhook), cadastre a URL
   `https://appproducaoconfeccao.vercel.app/api/webhooks/hotmart`
   (ajuste o domínio se usar um próprio) e marque os eventos:
   **Compra aprovada**, **Compra completa**, **Compra atrasada**,
   **Compra protestada** (chargeback em andamento), **Cancelamento de
   assinatura**, **Compra cancelada**, **Compra reembolsada** e
   **Chargeback**.
3. O casamento é pelo **e-mail**: o comprador precisa assinar na
   Hotmart com o mesmo e-mail da conta no FIBRALTEX. Se não houver
   conta com aquele e-mail, o webhook responde `200` e ignora (não
   trava a fila) — a ativação só acontece num evento futuro, já com a
   conta criada.

Comportamento: compra aprovada/completa → `active` com vencimento de
35 dias (cada renovação aprovada renova); atrasada/protestada →
`past_due`; cancelamento de assinatura/compra cancelada → `canceled`;
reembolso/chargeback → `expired`. Outros eventos são ignorados com
`200`.

## Segurança

- Nenhum segredo no bundle do cliente: só URL pública + anon key (com RLS).
- API autenticada por JWT validado no servidor; sem token válido → `401`.
- Validação de entrada por whitelist (tipo, tamanho, enum) em todas as rotas.
- Headers de segurança (CSP, HSTS, X-Frame-Options etc.) via `vercel.json`.
- Isolamento total entre clientes: queries sempre filtradas por `user_id`
  do token, com checagem de posse das chaves estrangeiras.

# Orçamento Familiar — Gestão Financeira Mensal para Casal

Aplicativo web/PWA de **gestão financeira mensal para casal (orçamento familiar)**, em PT-BR e em R$, com visão mensal, grade de projeção anual de 12 meses, cartões com parcelas automáticas, metas e caixinhas de reserva.

> O app inicia **zerado**, pronto para uso real: nenhum valor financeiro fictício no código. Apenas uma estrutura inicial de **categorias editáveis** (adicionar, renomear, excluir).

## ✨ Funcionalidades (v1)

- **Dashboard mensal** — Receitas, Despesas, Saldo do Mês, Saldo Acumulado, Reserva; gráfico de gastos por categoria (clique na fatia filtra os lançamentos); gráfico Receita vs. Despesa + linha de Saldo Acumulado nos 12 meses; % de comprometimento da renda.
- **Grade de Projeção (12 meses)** — tabela estilo planilha com Receitas, Despesas Fixas, Cartões, Eventuais, Total de Despesas, Saldo do Mês e Saldo Acumulado (carrega o mês anterior, inclusive negativo). **Edição inline**: clique numa célula para ajustar o valor planejado; totais e gráficos atualizam na hora.
- **Lançamentos** — criar/editar/excluir, filtros por pessoa (Eu / Cônjuge / Casal), categoria e status (Pago / Pendente / Atrasado) com alerta visual de vencimento; recorrência mensal e **parcelamento em N vezes** (gera as parcelas automaticamente nos meses seguintes).
- **Cartões de crédito** — CRUD (titular, limite, fechamento, vencimento), fatura do mês por cartão, uso do limite (%) e compra parcelada.
- **Planejado vs. Realizado** — teto mensal por categoria com barra verde/âmbar/vermelho.
- **Metas e Caixinhas** — valor-alvo, progresso, aporte/retirada e previsão de conclusão pelo aporte mensal.
- **Lançamento rápido** — botão flutuante `+` (bottom nav no celular, sidebar no desktop) abre bottom sheet/modal.
- **Modo privacidade** — olhinho no topo oculta/borra todos os valores em R$.
- **Dark mode + light mode** — dark profundo (`#09090B`, cards `#18181B`); claro `#F8FAFC`; destaque esmeralda.
- **Backup** — exportar CSV, exportar/importar backup JSON.
- **Compartilhar por arquivo** — gera um único arquivo `.orcamento.json` com todos os dados e orçamentos para enviar por WhatsApp/e-mail; quem recebe importa com prévia e escolhe substituir tudo ou mesclar sem duplicar.
- **PWA** — instalável na tela inicial (manifest + service worker), mobile-first.

## 🧱 Stack

React 19 + TypeScript + Vite · Tailwind CSS 3 · Recharts · Framer Motion · Lucide Icons · PWA (manifest + SW próprio).

## 🚀 Como rodar

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # tsc + vite build
npm run preview    # serve o build de produção
```

## ☁️ Deploy

**Vercel** (recomendado): importe o repositório, framework **Vite**, build `npm run build`, output `dist`. O `vercel.json` já trata o SPA fallback.

**Netlify**: build `npm run build`, publish `dist` (o `netlify.toml` já está configurado).

## 🔐 Supabase (opcional — sincronização do casal)

Sem configuração, o app funciona 100% em **modo local** (localStorage, chave versionada `orcamento-familiar:v1`).

Para sincronizar a família na nuvem:

1. Crie um projeto em [supabase.com](https://supabase.com) e rode `supabase/schema.sql` no SQL Editor (tabelas `households`, `members`, `categories`, `transactions`, `cards`, `goals`, `planned`, com RLS habilitado).
2. Copie `.env.example` para `.env` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
3. O app detecta a configuração automaticamente (`src/lib/supabase.ts`); a sincronização bidirecional completa está no roadmap (Fase 2).

## 📤 Compartilhar o orçamento por arquivo

Sim — e já está no app, sem precisar de conta em nuvem. O app gera **um único arquivo** com todos os dados e orçamentos e oferece a importação dele em outro celular.

### Passo a passo

1. No app, vá em **Configurações → Compartilhar com a família**.
2. Toque em **"Gerar arquivo do orçamento"** (baixa `orcamento-familiar-AAAA-MM-DD.orcamento.json`) ou em **"Compartilhar…"** (abre o menu do celular para enviar direto por WhatsApp, e-mail etc.).
3. Quem receber abre o app no celular dele, vai no mesmo lugar e toca em **"Importar arquivo do orçamento"**, escolhendo o arquivo recebido.
4. O app mostra uma **prévia** (família, data de exportação e contagens) e oferece duas opções:
   - **Substituir tudo** — apaga os dados atuais do aparelho e coloca os do arquivo no lugar (faça um backup antes, se quiser guardar uma cópia).
   - **Mesclar com meus dados** — mantém o que já existe e só adiciona o que ainda não existe, sem duplicar lançamentos, cartões, metas ou valores planejados (comparação por id; nome da família e saldo inicial não são mesclados).

### O que vai no arquivo

Lançamentos (incluindo parcelas e recorrências), categorias com teto mensal, cartões (titular, limite, fechamento, vencimento), metas/caixinhas e todos os valores planejados da grade de 12 meses — no formato versionado `orcamento-familiar-share` v1 (ver `src/lib/share.ts`). O backup JSON antigo da v1 continua sendo aceito na importação.

### Limitação

Isso **não é sincronização em tempo real**: o arquivo é uma foto do orçamento naquele momento. Quando algo mudar, gere e envie um arquivo novo. Para os dois verem e editarem o mesmo orçamento ao mesmo tempo, use a sincronização Supabase (seção acima).

## 🗂️ Arquitetura

```
src/
├── components/
│   ├── ui/            # Money, Card, Modal, Toasts, StatCard, ProgressBar, Badge, EmptyState
│   ├── layout/        # AppShell (sidebar desktop + bottom nav mobile), MonthNav
│   └── transactions/  # TransactionForm (parcelas, recorrência, cartão)
├── pages/             # Dashboard, Grade (projeção 12m), Lancamentos, Cartoes, Metas, Config
├── hooks/             # (reservado — hooks compartilhados)
├── lib/               # format (R$, DD/MM/AAAA), calc, storage, supabase, icons
├── store/             # AppContext (reducer + persistência + tema + privacidade + toasts)
├── types/             # modelo de dados
└── data/              # seed-categories.ts (categorias iniciais, sem valores)
```

### Modelo de dados (resumo)

| Entidade | Campos principais |
|---|---|
| `Category` | `name`, `kind` (receita\|fixa\|cartao\|eventual), `color`, `icon`, `budgetMonthly?` |
| `Transaction` | `description`, `amount`, `type`, `categoryId`, `owner` (eu\|conjuge\|casal), `date`, `status`, `cardId?`, `recurring?` (`installmentsTotal`, `installmentNumber`, `groupId`) |
| `Card` | `name`, `holder`, `limit`, `closingDay`, `dueDay`, `color` |
| `Goal` | `name`, `target`, `current`, `monthlyContribution?`, `deadline?` |
| `PlannedCell` | `categoryId`, `year`, `month`, `amount` (valor planejado da grade) |

## 🗺️ Plano de fases

- **MVP (esta v1)** — tudo acima, modo local.
- **Fase 2** — sincronização Supabase em tempo real (mesma household para os dois), auth por e-mail/convite e RLS por `household_id`.
- **Fase 3** — divisão proporcional de despesas (50/50 ou por renda), relatórios PDF, lembretes de vencimento, importação de extrato (OFX/CSV de banco), metas com aporte automático.

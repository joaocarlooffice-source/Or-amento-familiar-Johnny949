# Orçamento Familiar — Gestão Financeira Mensal para Casal

Aplicativo web/PWA de **gestão financeira mensal para casal (orçamento familiar)**, em PT-BR e em R$, com visão mensal, grade de projeção anual de 12 meses, cartões com parcelas automáticas, metas e caixinhas de reserva.

> O app inicia **zerado**, pronto para uso real: nenhum valor financeiro fictício no código. Apenas uma estrutura inicial de **categorias editáveis** (adicionar, renomear, excluir).

## ✨ Funcionalidades (v1)

- **Dashboard mensal** — Saldo atual em destaque no topo + saldo previsto no fim do mês (a partir dos valores planejados), resumo mensal limpo (receitas / despesas / saldo do mês), cartões com fatura do mês e uso do limite, reserva com progresso das metas, gastos por categoria em lista com ícone, barra de progresso e valor (o donut continua clicável e filtra os lançamentos); gráfico Receita vs. Despesa + linha de Saldo Acumulado nos 12 meses; % de comprometimento da renda.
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
- **Temas de cor** — 7 cores de destaque (Esmeralda, Índigo, Violeta, Rosa, Âmbar, Céu, Coral) + modo Claro / Escuro / Sistema, em Configurações → Tema e cores ou no botão de paleta no topo. A escolha fica salva no aparelho. Receitas continuam verdes e despesas rosas (cores semânticas não mudam).
- **PWA** — instalável na tela inicial (manifest com caminhos relativos + service worker gerado no build pelo vite-plugin-pwa), funciona offline. No GitHub Pages o app vive num subcaminho (`/Or-amento-familiar-Johnny949/`); por isso o manifest usa `start_url`/`scope` e ícones relativos (`./`).

## 🧱 Stack

React 19 + TypeScript + Vite · Tailwind CSS 3 · Recharts · Framer Motion · Lucide Icons · PWA offline-first (manifest + service worker gerado pelo vite-plugin-pwa).

## 🚀 Como rodar (sem hospedagem)

O app **não é hospedado em lugar nenhum** (sem Vercel/Netlify) — ele roda local e offline. Para usar no dia a dia, basta abrir o build de produção no navegador do celular ou do computador e instalar na tela inicial (PWA).

```bash
npm install
npm run dev        # http://localhost:5173 (desenvolvimento)
npm run build      # tsc + vite build (gera dist/ com o service worker)
npm run preview    # serve o build de produção em http://localhost:4173
```

### Acessar do celular na rede local

1. No computador, rode o preview expondo a rede local:
   ```bash
   npm run preview -- --host
   ```
2. Anote o endereço de rede que o Vite mostra (ex.: `http://192.168.0.10:4173`).
3. No celular, conectado no **mesmo Wi-Fi**, abra esse endereço no navegador e toque em **"Adicionar à tela inicial"** — o app passa a abrir como aplicativo, offline.

> Sem configurar nada, o app funciona 100% em **modo local** (localStorage, chave versionada `orcamento-familiar:v1`). A sincronização entre os dois celulares do casal é feita via GitHub — ver a seção abaixo.

## ☁️ Sincronização via GitHub (sem banco externo)

### O que mudou e por quê

O plano original era sincronizar o casal por Supabase (banco na nuvem, com tabelas, RLS e auth) — **Supabase descartado**. Manter um banco externo significava mais uma conta, mais um serviço para cuidar e mais custo/complexidade para um orçamento familiar de duas pessoas. A sincronização agora usa o GitHub como "nuvem": os dados vivem num único arquivo JSON (`data/financas.json`) dentro de um repositório **privado**, e cada aparelho lê/escreve esse arquivo com um token pessoal. Nada de banco externo, nada de hospedagem — o app continua 100% local e offline-first, e o GitHub só entra quando há internet para sincronizar.

### O que fica onde

| O quê | Onde fica |
|---|---|
| Dados do orçamento (lançamentos, cartões, metas, planejado) | `data/financas.json` no repositório privado do GitHub |
| Token de acesso (Fine-Grained PAT) | **Só no localStorage de cada aparelho** — nunca no código, nunca num `.env`, nunca no repositório |
| Código do app | Repositório (público ou privado, à escolha) |

### Passo a passo

1. **Torne o repositório de dados privado** — no GitHub, abra o repositório → **Settings → Danger Zone → Change visibility → Make private**. (Os dados financeiros nunca devem ficar num repo público.)
2. **Crie o Fine-Grained PAT** — GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Dê um nome (ex.: `orcamento-familiar`), escolha **só este repositório** em "Repository access" e, em "Repository permissions", conceda **Contents: Read and Write**. Copie o token gerado (ele só aparece uma vez).
3. **Configure o 1º aparelho** — no app, vá em **Configurações → Conexão com GitHub** (ou no modal de primeiro acesso) e informe o dono do repositório, o nome do repositório e o token. O app testa a conexão e, se o arquivo `data/financas.json` ainda não existir, envia os dados atuais do aparelho.
4. **Configure o 2º celular** — na mesma tela de conexão há a opção de gerar um **QR/link de configuração**, que carrega dono + repositório **sem o token** (por segurança, o token nunca viaja no link). No outro aparelho, escaneie/abra o link e **digite o token lá** — ou, se preferir, cole a configuração completa manualmente. Cada aparelho guarda o seu próprio token no seu próprio localStorage.
5. **Como resolver conflito** — se os dois aparelhos mudarem os dados ao mesmo tempo, o app detecta e oferece três opções: **Mesclar (recomendado)** — junta as mudanças dos dois lados sem duplicar (comparação por id); **Usar nuvem** — descarta o que está no aparelho e fica com a versão do GitHub; **Enviar meus dados** — sobrescreve o GitHub com o que está no aparelho.
6. **Como revogar o token** — GitHub → **Settings → Developer settings → Personal access tokens → Tokens → Revoke** no token usado. Depois disso o app **volta a funcionar em modo local** (nada se perde: os dados continuam no aparelho) e pede um novo token na próxima tentativa de sincronização. Para trocar o token, gere um novo PAT e informe-o em **Configurações → Conexão com GitHub**.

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

Isso **não é sincronização em tempo real**: o arquivo é uma foto do orçamento naquele momento. Quando algo mudar, gere e envie um arquivo novo. Para os dois verem e editarem o mesmo orçamento continuamente, use a **sincronização via GitHub** (seção acima) — o arquivo compartilhável continua existindo como alternativa avulsa (por exemplo, para enviar o orçamento a alguém fora do casal) e convive com o sync: quem usa o sync não precisa do arquivo, e quem recebe o arquivo não precisa configurar o GitHub.

## 💾 Fallback offline + backup manual

O app é **offline-first**: sem internet ele funciona normalmente com os dados do aparelho, e a sincronização com o GitHub acontece quando a conexão volta. Se o GitHub ficar fora do ar (ou o token expirar), nada se perde — o app segue em modo local e avisa que a sincronização está pendente.

Além do sync, o backup manual continua existindo e é recomendado de tempos em tempos:

- **Exportar CSV** — planilha dos lançamentos.
- **Exportar/importar backup JSON** — cópia completa dos dados do aparelho.
- **Arquivo `.orcamento.json`** — arquivo único compartilhável (ver seção acima), aceito também na importação junto com o backup JSON legado da v1.

## 🗂️ Arquitetura

```
src/
├── components/
│   ├── ui/            # Money, Card, Modal, Toasts, StatCard, ProgressBar, Badge, EmptyState
│   ├── layout/        # AppShell (sidebar desktop + bottom nav mobile), MonthNav
│   └── transactions/  # TransactionForm (parcelas, recorrência, cartão)
├── pages/             # Dashboard, Grade (projeção 12m), Lancamentos, Cartoes, Metas, Config
├── hooks/             # (reservado — hooks compartilhados)
├── lib/               # format (R$, DD/MM/AAAA), calc, storage, github-sync, github-config-share, share, icons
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
- **Fase 2** — **sincronização via GitHub** (`data/financas.json` em repo privado + PAT no localStorage de cada aparelho, com resolução de conflito: mesclar / usar nuvem / enviar meus dados) e configuração do 2º aparelho por QR/link.
- **Fase 3** — divisão proporcional de despesas (50/50 ou por renda), relatórios PDF, lembretes de vencimento, importação de extrato (OFX/CSV de banco), metas com aporte automático.

> Histórico: a Fase 2 previa sincronização Supabase em tempo real (mesma household para os dois, auth por e-mail/convite e RLS por `household_id`) — **Supabase descartado** em favor do sync via GitHub (ver "Sincronização via GitHub"). Não há hospedagem (Vercel/Netlify) nem banco externo no plano.

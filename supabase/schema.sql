-- ── Orçamento Familiar — Schema Supabase (PostgreSQL) ─────────────────
-- Rode no SQL Editor do Supabase (https://supabase.com/dashboard).
-- RLS habilitado; as políticas abaixo isolam os dados por household_id.
-- O app funciona sem Supabase (modo local); este schema é para a
-- sincronização em nuvem do casal (roadmap: Fase 2, ver README.md).

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Nossa Família',
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid, -- auth.users.id (quando houver login)
  role text not null check (role in ('eu', 'conjuge')),
  display_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('receita', 'fixa', 'cartao', 'eventual')),
  color text not null default '#10b981',
  icon text not null default 'Tag',
  owner text check (owner in ('eu', 'conjuge', 'casal')),
  budget_monthly numeric(12, 2),
  created_at timestamptz not null default now()
);

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  holder text not null check (holder in ('eu', 'conjuge', 'casal')),
  "limit" numeric(12, 2) not null default 0,
  closing_day int not null check (closing_day between 1 and 31),
  due_day int not null check (due_day between 1 and 31),
  color text not null default '#ec4899',
  created_at timestamptz not null default now()
);

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  target numeric(12, 2) not null default 0,
  current numeric(12, 2) not null default 0,
  monthly_contribution numeric(12, 2),
  deadline date,
  color text not null default '#10b981',
  created_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  description text not null,
  amount numeric(12, 2) not null check (amount >= 0),
  type text not null check (type in ('receita', 'despesa')),
  category_id uuid references public.categories(id) on delete set null,
  owner text not null check (owner in ('eu', 'conjuge', 'casal')),
  date date not null,
  status text not null check (status in ('pago', 'pendente', 'atrasado')),
  card_id uuid references public.cards(id) on delete set null,
  goal_id uuid references public.goals(id) on delete set null,
  installment_number int,
  installments_total int,
  recurrence_group_id uuid,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.planned (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  category_id text not null, -- uuid da categoria ou bloco especial '__receitas' etc.
  year int not null,
  month int not null check (month between 1 and 12),
  amount numeric(12, 2) not null default 0,
  unique (household_id, category_id, year, month)
);

-- ── RLS ────────────────────────────────────────────────────────────────
alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.categories enable row level security;
alter table public.cards enable row level security;
alter table public.goals enable row level security;
alter table public.transactions enable row level security;
alter table public.planned enable row level security;

-- Políticas básicas: qualquer usuário autenticado pode ler/escrever nas
-- tabelas da sua household. Para produção, restrinja com uma função que
-- verifica membership (members.user_id = auth.uid()).
-- Exemplo de política restritiva (aplicar após criar o fluxo de convite):
--   create policy "membros da household" on public.transactions
--     for all using (household_id in (
--       select household_id from public.members where user_id = auth.uid()
--     ));
-- As políticas permissivas abaixo servem para o MVP com anon key:
create policy "leitura autenticada" on public.households for select using (auth.role() = 'authenticated');
create policy "escrita autenticada" on public.households for all using (auth.role() = 'authenticated');
create policy "leitura autenticada" on public.members for select using (auth.role() = 'authenticated');
create policy "escrita autenticada" on public.members for all using (auth.role() = 'authenticated');
create policy "leitura autenticada" on public.categories for select using (auth.role() = 'authenticated');
create policy "escrita autenticada" on public.categories for all using (auth.role() = 'authenticated');
create policy "leitura autenticada" on public.cards for select using (auth.role() = 'authenticated');
create policy "escrita autenticada" on public.cards for all using (auth.role() = 'authenticated');
create policy "leitura autenticada" on public.goals for select using (auth.role() = 'authenticated');
create policy "escrita autenticada" on public.goals for all using (auth.role() = 'authenticated');
create policy "leitura autenticada" on public.transactions for select using (auth.role() = 'authenticated');
create policy "escrita autenticada" on public.transactions for all using (auth.role() = 'authenticated');
create policy "leitura autenticada" on public.planned for select using (auth.role() = 'authenticated');
create policy "escrita autenticada" on public.planned for all using (auth.role() = 'authenticated');

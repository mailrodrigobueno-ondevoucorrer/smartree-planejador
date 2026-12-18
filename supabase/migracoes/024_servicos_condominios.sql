-- SmarTree · Serviços: cadastro de condomínios (clientes da empresa de manutenção).
-- O Master cadastra; todos do módulo leem para preencher a OS e o orçamento automaticamente.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Requer a migração 014.
create table if not exists public.servicos_condominios (
  id              uuid primary key default gen_random_uuid(),
  publisher_id    text not null references public.publishers(id) on delete cascade,
  nome            text not null check (length(trim(nome)) between 2 and 120),
  contato         text,
  telefone        text,
  email           text,
  endereco        text,
  bairro          text,
  cidade          text,
  estado          text,
  contrato        boolean not null default false,
  valor_centavos  bigint not null default 0 check (valor_centavos >= 0),
  obs             text,
  ativo           boolean not null default true,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now()
);
create unique index if not exists servicos_condominios_nome on public.servicos_condominios (publisher_id, lower(nome));
alter table public.servicos_condominios enable row level security;
drop policy if exists servicos_cond_ler on public.servicos_condominios;
drop policy if exists servicos_cond_gravar on public.servicos_condominios;
create policy servicos_cond_ler on public.servicos_condominios for select
  using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('servicos')));
create policy servicos_cond_gravar on public.servicos_condominios for all
  using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.eh_master()))
  with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.eh_master()));
grant select, insert, update, delete on public.servicos_condominios to authenticated;

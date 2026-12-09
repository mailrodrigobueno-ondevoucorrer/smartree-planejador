-- SmarTree · módulo UX (Validador de posições)
-- Guarda o plano de posições de anúncio de cada página do publisher (computador e celular).
-- Admin vê e edita tudo; usuários do publisher veem e editam os planos do próprio publisher (perfil Master).
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Não altera nenhuma tabela existente.

create table if not exists public.ux_planos (
  id            text primary key,                       -- "<publisher_id>|<página>"
  publisher_id  text not null references public.publishers(id) on delete cascade,
  pagina        text not null check (char_length(pagina) between 3 and 500),
  posicoes      jsonb not null default '{"desk":[],"cel":[]}'::jsonb,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);
create index if not exists ux_planos_pub on public.ux_planos (publisher_id, atualizado_em desc);

alter table public.ux_planos enable row level security;
grant select, insert, update, delete on public.ux_planos to authenticated;

drop policy if exists ux_planos_acesso on public.ux_planos;
create policy ux_planos_acesso on public.ux_planos for all to authenticated
  using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('ux')))
  with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('ux')));

-- formulário de contratação do site passa a aceitar o módulo UX
alter table public.contratacoes drop constraint if exists contratacoes_modulos_check;
alter table public.contratacoes add constraint contratacoes_modulos_check
  check (cardinality(modulos) between 1 and 4 and modulos <@ array['Comercial','BI','Social Listening','UX']);

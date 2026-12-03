-- SmarTree · módulo de Análise de receita
-- Base diária por bloco de anúncio (importada da planilha do GAM), uma linha por publisher.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Pode ser executado de novo sem perder dados.

create table if not exists public.analise_bases (
  publisher_id  text primary key references public.publishers(id) on delete cascade,
  dados         jsonb not null,           -- blocos, dias e métricas diárias (impressões, receita, solicitações, Active View, cliques)
  atualizado_em timestamptz not null default now()
);

alter table public.analise_bases enable row level security;

drop policy if exists analise_ler   on public.analise_bases;
drop policy if exists analise_admin on public.analise_bases;
create policy analise_ler   on public.analise_bases for select using (public.eh_admin() or publisher_id = public.meu_publisher());
create policy analise_admin on public.analise_bases for all    using (public.eh_admin()) with check (public.eh_admin());

grant select, insert, update, delete on public.analise_bases to authenticated;

-- tela de login no subdomínio: além do nome e da marca, informa o módulo do publisher
create or replace function public.marca_publica(p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('nome', dados->>'nome', 'marca', coalesce(dados->'marca', '{}'::jsonb), 'modulo', coalesce(dados->>'modulo', 'planejador'))
  from public.publishers where id = p_id;
$$;
grant execute on function public.marca_publica(text) to anon, authenticated;

-- =====================================================================
-- SmarTree · Planejador de Propostas — estrutura do banco (Supabase)
-- Rode este arquivo inteiro no Supabase: SQL Editor › New query › Run.
-- Pode ser executado de novo sem perder dados.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- tabelas ----------
create table if not exists public.perfis (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  nome       text,
  empresa    text,
  admin      boolean not null default false,
  criado_em  timestamptz not null default now()
);

create table if not exists public.publishers (
  id            text primary key check (id ~ '^[a-z0-9-]{1,64}$'),
  dados         jsonb not null,           -- formatos, CPMs, segmentos, inventário do GAM, marca
  atualizado_em timestamptz not null default now()
);

create table if not exists public.acessos (
  user_id      uuid primary key references public.perfis(id) on delete cascade,
  publisher_id text not null references public.publishers(id) on delete cascade,
  concedido_em timestamptz not null default now()
);

create table if not exists public.propostas (
  id           uuid primary key default gen_random_uuid(),
  publisher_id text not null references public.publishers(id) on delete cascade,
  criado_por   uuid default auth.uid() references public.perfis(id) on delete set null,
  dados        jsonb not null,
  criado_em    timestamptz not null default now()
);
create index if not exists propostas_publisher_idx on public.propostas(publisher_id);

create table if not exists public.convites (
  email         text primary key check (email = lower(email)),
  publisher_id  text not null references public.publishers(id) on delete cascade,
  convidado_por uuid default auth.uid() references public.perfis(id) on delete set null,
  criado_em     timestamptz not null default now()
);

-- ---------- funções auxiliares ----------
create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select admin from public.perfis where id = auth.uid()), false);
$$;

create or replace function public.meu_publisher() returns text
language sql stable security definer set search_path = public as $$
  select publisher_id from public.acessos where user_id = auth.uid();
$$;

-- perfil criado automaticamente no primeiro login (e acesso liberado se houver convite)
create or replace function public.criar_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_pub text;
begin
  insert into public.perfis (id, email) values (new.id, new.email) on conflict (id) do nothing;
  select publisher_id into v_pub from public.convites where email = lower(new.email);
  if v_pub is not null then
    insert into public.acessos (user_id, publisher_id) values (new.id, v_pub)
      on conflict (user_id) do update set publisher_id = excluded.publisher_id, concedido_em = now();
    delete from public.convites where email = lower(new.email);
  end if;
  return new;
end; $$;
drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.criar_perfil();

-- ninguém se torna admin sozinho (o SQL Editor, sem usuário logado, pode)
create or replace function public.proteger_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.admin is distinct from old.admin and auth.uid() is not null and not public.eh_admin() then
    raise exception 'Só administradores podem alterar quem é admin';
  end if;
  return new;
end; $$;
drop trigger if exists proteger_admin on public.perfis;
create trigger proteger_admin before update on public.perfis
  for each row execute function public.proteger_admin();

-- ---------- regras de acesso (cada publisher só enxerga o que é dele) ----------
alter table public.perfis     enable row level security;
alter table public.publishers enable row level security;
alter table public.acessos    enable row level security;
alter table public.propostas  enable row level security;
alter table public.convites   enable row level security;

drop policy if exists perfis_ler    on public.perfis;
drop policy if exists perfis_editar on public.perfis;
create policy perfis_ler    on public.perfis for select using (id = auth.uid() or public.eh_admin());
create policy perfis_editar on public.perfis for update using (id = auth.uid() or public.eh_admin())
                                                with check (id = auth.uid() or public.eh_admin());

drop policy if exists publishers_ler   on public.publishers;
drop policy if exists publishers_admin on public.publishers;
create policy publishers_ler   on public.publishers for select using (public.eh_admin() or id = public.meu_publisher());
create policy publishers_admin on public.publishers for all    using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists acessos_ler   on public.acessos;
drop policy if exists acessos_admin on public.acessos;
create policy acessos_ler   on public.acessos for select using (user_id = auth.uid() or public.eh_admin());
create policy acessos_admin on public.acessos for all    using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists propostas_ler     on public.propostas;
drop policy if exists propostas_criar   on public.propostas;
drop policy if exists propostas_editar  on public.propostas;
drop policy if exists propostas_excluir on public.propostas;
create policy propostas_ler     on public.propostas for select using (public.eh_admin() or publisher_id = public.meu_publisher());
create policy propostas_criar   on public.propostas for insert with check (public.eh_admin() or publisher_id = public.meu_publisher());
create policy propostas_editar  on public.propostas for update using (public.eh_admin() or publisher_id = public.meu_publisher())
                                                      with check (public.eh_admin() or publisher_id = public.meu_publisher());
create policy propostas_excluir on public.propostas for delete using (public.eh_admin() or publisher_id = public.meu_publisher());

drop policy if exists convites_admin on public.convites;
create policy convites_admin on public.convites for all using (public.eh_admin()) with check (public.eh_admin());

-- ---------- logos dos publishers (leitura pública, envio só por admin) ----------
insert into storage.buckets (id, name, public) values ('logos', 'logos', true) on conflict (id) do nothing;
drop policy if exists logos_ler     on storage.objects;
drop policy if exists logos_inserir on storage.objects;
drop policy if exists logos_alterar on storage.objects;
drop policy if exists logos_excluir on storage.objects;
create policy logos_ler     on storage.objects for select using (bucket_id = 'logos');
create policy logos_inserir on storage.objects for insert with check (bucket_id = 'logos' and public.eh_admin());
create policy logos_alterar on storage.objects for update using (bucket_id = 'logos' and public.eh_admin());
create policy logos_excluir on storage.objects for delete using (bucket_id = 'logos' and public.eh_admin());

-- ---------- permissões de acesso pela API (o site usa o papel "authenticated") ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.perfis, public.publishers, public.acessos, public.propostas, public.convites to authenticated;
grant execute on function public.eh_admin(), public.meu_publisher() to authenticated;

-- perfis de quem já tinha entrado antes desta estrutura existir
insert into public.perfis (id, email) select id, email from auth.users on conflict (id) do nothing;

-- ---------- marca do publisher na tela de login (só nome e identidade visual) ----------
create or replace function public.marca_publica(p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('nome', dados->>'nome', 'marca', coalesce(dados->'marca', '{}'::jsonb), 'modulo', coalesce(dados->>'modulo', 'planejador'))
  from public.publishers where id = p_id;
$$;
grant execute on function public.marca_publica(text) to anon, authenticated;

-- ---------- módulo de Análise de receita: base diária por bloco ----------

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

-- ---------- análise de receita: atualização automática pela planilha ----------

create table if not exists public.integracoes (
  publisher_id  text primary key references public.publishers(id) on delete cascade,
  token         text not null,
  config        jsonb not null default '{}'::jsonb,   -- nome do relatório no GAM, frequência, horário, planilha
  atualizado_em timestamptz not null default now()
);
alter table public.integracoes enable row level security;
drop policy if exists integracoes_admin on public.integracoes;
create policy integracoes_admin on public.integracoes for all using (public.eh_admin()) with check (public.eh_admin());
grant select, insert, update, delete on public.integracoes to authenticated;

-- recebe linhas [dia, bloco, impressões, receita, solicitações, visíveis, mensuráveis, cliques]
-- e junta com a base: dias e blocos repetidos são substituídos pelos novos
create or replace function public.analise_importar(p_publisher text, p_token text, p_linhas jsonb, p_origem text default 'Planilha Google')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_base jsonb; v_linhas jsonb; v_arq jsonb; v_n int;
begin
  if p_token is null or length(p_token) < 20 or not exists (select 1 from public.integracoes where publisher_id = p_publisher and token = p_token) then
    raise exception 'Código de integração inválido para %', p_publisher;
  end if;
  if jsonb_typeof(p_linhas) <> 'array' then raise exception 'p_linhas precisa ser uma lista'; end if;
  v_n := jsonb_array_length(p_linhas);
  select dados into v_base from public.analise_bases where publisher_id = p_publisher;
  with novas as (
    select l from jsonb_array_elements(p_linhas) l
    where jsonb_typeof(l) = 'array' and (l->>0) ~ '^\d{4}-\d{2}-\d{2}$' and coalesce(l->>1, '') <> ''
  ), antigas as (
    select case when jsonb_typeof(l->1) = 'number' then jsonb_set(l, '{1}', coalesce(v_base->'blocos'->((l->>1)::int), to_jsonb((l->>1)))) else l end as l
    from jsonb_array_elements(coalesce(v_base->'linhas', '[]'::jsonb)) l
  ), antigas_restantes as (
    select a.l from antigas a where not exists (select 1 from novas n where n.l->>0 = a.l->>0 and n.l->>1 = a.l->>1)
  ), todas as (
    select distinct on (l->>0, l->>1, coalesce(l->>8, '')) l from (select l, 1 as ord from novas union all select l, 2 from antigas_restantes) x
    order by l->>0, l->>1, coalesce(l->>8, ''), ord
  )
  select coalesce(jsonb_agg(l order by l->>0, l->>1, coalesce(l->>8, '')), '[]'::jsonb) into v_linhas from todas;
  v_arq := coalesce(v_base->'arquivos', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('nome', p_origem, 'em', now(), 'registros', v_n, 'auto', true));
  if jsonb_array_length(v_arq) > 20 then
    select jsonb_agg(e order by i) into v_arq from jsonb_array_elements(v_arq) with ordinality t(e, i) where i > jsonb_array_length(v_arq) - 20;
  end if;
  insert into public.analise_bases (publisher_id, dados, atualizado_em)
    values (p_publisher, jsonb_build_object('v', 2, 'linhas', v_linhas, 'arquivos', v_arq), now())
    on conflict (publisher_id) do update set dados = excluded.dados, atualizado_em = now();
  update public.integracoes set config = config || jsonb_build_object('ultimaAtualizacao', now(), 'ultimosRegistros', v_n) where publisher_id = p_publisher;
  return jsonb_build_object('ok', true, 'recebidos', v_n, 'total', jsonb_array_length(v_linhas));
end; $$;
revoke all on function public.analise_importar(text, text, jsonb, text) from public;
grant execute on function public.analise_importar(text, text, jsonb, text) to anon, authenticated;

-- ---------- social listening: base coletada das redes ----------

create table if not exists public.social_bases (
  publisher_id  text primary key references public.publishers(id) on delete cascade,
  dados         jsonb not null default '{}'::jsonb,   -- {redes:{instagram:{perfil, fotos:{dia:{seg,pubs}}, posts:{id:{...}}, coletadoEm}}}
  atualizado_em timestamptz not null default now()
);
alter table public.social_bases enable row level security;
drop policy if exists social_ler   on public.social_bases;
drop policy if exists social_admin on public.social_bases;
create policy social_ler   on public.social_bases for select using (public.eh_admin() or publisher_id = public.meu_publisher());
create policy social_admin on public.social_bases for all    using (public.eh_admin()) with check (public.eh_admin());
grant select, insert, update, delete on public.social_bases to authenticated;

-- recebe a coleta de um dia: perfil (seguidores, publicações) e lista de publicações recentes
-- as publicações são atualizadas pelo id (curtidas e comentários mudam com o tempo); a foto do dia guarda os seguidores
create or replace function public.social_importar(p_publisher text, p_token text, p_rede text, p_dia text, p_perfil jsonb, p_posts jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; r jsonb; v_posts jsonb;
begin
  if p_token is null or length(p_token) < 20 or not exists (select 1 from public.integracoes where publisher_id = p_publisher and token = p_token) then
    raise exception 'Código de integração inválido para %', p_publisher;
  end if;
  if p_rede not in ('instagram','tiktok','facebook') then raise exception 'Rede inválida: %', p_rede; end if;
  if p_dia !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Data inválida: %', p_dia; end if;
  select dados into v from public.social_bases where publisher_id = p_publisher;
  v := coalesce(v, '{}'::jsonb);
  if v->'redes' is null then v := v || '{"redes":{}}'::jsonb; end if;
  r := coalesce(v#>array['redes', p_rede], '{}'::jsonb);
  select coalesce(jsonb_object_agg(e->>'id', e), '{}'::jsonb) into v_posts
    from jsonb_array_elements(coalesce(p_posts, '[]'::jsonb)) e where coalesce(e->>'id', '') <> '';
  r := r || jsonb_build_object(
    'perfil', coalesce(p_perfil, '{}'::jsonb),
    'fotos', coalesce(r->'fotos', '{}'::jsonb) || jsonb_build_object(p_dia, jsonb_build_object('seg', p_perfil->'seguidores', 'pubs', p_perfil->'publicacoes')),
    'posts', coalesce(r->'posts', '{}'::jsonb) || v_posts,
    'coletadoEm', now());
  v := jsonb_set(v, array['redes', p_rede], r, true);
  insert into public.social_bases (publisher_id, dados, atualizado_em) values (p_publisher, v, now())
    on conflict (publisher_id) do update set dados = excluded.dados, atualizado_em = now();
  return jsonb_build_object('ok', true, 'posts', jsonb_array_length(coalesce(p_posts, '[]'::jsonb)), 'totalPosts', (select count(*) from jsonb_object_keys(r->'posts')));
end; $$;
revoke all on function public.social_importar(text, text, text, text, jsonb, jsonb) from public;
grant execute on function public.social_importar(text, text, text, text, jsonb, jsonb) to anon, authenticated;

-- ---------- social listening: hashtags do Instagram ----------

create or replace function public.social_hashtags(p_publisher text, p_token text, p_dia text, p_tags jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; h jsonb; t text; novo jsonb; atual jsonb; n int := 0;
begin
  if p_token is null or length(p_token) < 20 or not exists (select 1 from public.integracoes where publisher_id = p_publisher and token = p_token) then
    raise exception 'Código de integração inválido para %', p_publisher;
  end if;
  if p_dia !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Data inválida: %', p_dia; end if;
  select dados into v from public.social_bases where publisher_id = p_publisher;
  v := coalesce(v, '{}'::jsonb);
  h := coalesce(v->'hashtags', '{}'::jsonb);
  -- p_tags: {"#tag": {"recentes": n, "engRecentes": soma, "posts": [{id, dia, legenda, curt, coment, link}]}}
  for t, novo in select * from jsonb_each(coalesce(p_tags, '{}'::jsonb)) loop
    atual := coalesce(h->t, '{}'::jsonb);
    atual := atual || jsonb_build_object(
      'dias', coalesce(atual->'dias', '{}'::jsonb) || jsonb_build_object(p_dia, jsonb_build_object('recentes', novo->'recentes', 'engRecentes', novo->'engRecentes')),
      'posts', coalesce(atual->'posts', '{}'::jsonb) || coalesce((select jsonb_object_agg(e->>'id', e) from jsonb_array_elements(coalesce(novo->'posts', '[]'::jsonb)) e where coalesce(e->>'id','') <> ''), '{}'::jsonb),
      'coletadoEm', now());
    h := h || jsonb_build_object(t, atual);
    n := n + 1;
  end loop;
  v := v || jsonb_build_object('hashtags', h);
  insert into public.social_bases (publisher_id, dados, atualizado_em) values (p_publisher, v, now())
    on conflict (publisher_id) do update set dados = excluded.dados, atualizado_em = now();
  return jsonb_build_object('ok', true, 'hashtags', n);
end; $$;
revoke all on function public.social_hashtags(text, text, text, jsonb) from public;
grant execute on function public.social_hashtags(text, text, text, jsonb) to anon, authenticated;

-- ---------- social listening: concorrentes no Instagram ----------

create or replace function public.social_concorrente(p_publisher text, p_token text, p_handle text, p_dia text, p_perfil jsonb, p_posts jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; c jsonb; k text; v_posts jsonb;
begin
  if p_token is null or length(p_token) < 20 or not exists (select 1 from public.integracoes where publisher_id = p_publisher and token = p_token) then
    raise exception 'Código de integração inválido para %', p_publisher;
  end if;
  if p_dia !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Data inválida: %', p_dia; end if;
  k := lower(regexp_replace(coalesce(p_handle, ''), '^@+', ''));
  if k = '' then raise exception 'Perfil do concorrente vazio'; end if;
  select dados into v from public.social_bases where publisher_id = p_publisher;
  v := coalesce(v, '{}'::jsonb);
  if v->'concorrentes' is null then v := v || '{"concorrentes":{}}'::jsonb; end if;
  c := coalesce(v#>array['concorrentes', k], '{}'::jsonb);
  select coalesce(jsonb_object_agg(e->>'id', e), '{}'::jsonb) into v_posts
    from jsonb_array_elements(coalesce(p_posts, '[]'::jsonb)) e where coalesce(e->>'id', '') <> '';
  c := c || jsonb_build_object(
    'perfil', coalesce(p_perfil, '{}'::jsonb),
    'fotos', coalesce(c->'fotos', '{}'::jsonb) || jsonb_build_object(p_dia, jsonb_build_object('seg', p_perfil->'seguidores', 'pubs', p_perfil->'publicacoes')),
    'posts', coalesce(c->'posts', '{}'::jsonb) || v_posts,
    'coletadoEm', now());
  v := jsonb_set(v, array['concorrentes', k], c, true);
  insert into public.social_bases (publisher_id, dados, atualizado_em) values (p_publisher, v, now())
    on conflict (publisher_id) do update set dados = excluded.dados, atualizado_em = now();
  return jsonb_build_object('ok', true, 'perfil', k, 'posts', jsonb_array_length(coalesce(p_posts, '[]'::jsonb)));
end; $$;
revoke all on function public.social_concorrente(text, text, text, text, jsonb, jsonb) from public;
grant execute on function public.social_concorrente(text, text, text, text, jsonb, jsonb) to anon, authenticated;

-- ---------- produto combinado: perfis de acesso e módulos por cliente ----------

alter table public.acessos  add column if not exists perfil text not null default 'master';
alter table public.convites add column if not exists perfil text not null default 'master';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'acessos_perfil_ok')  then alter table public.acessos  add constraint acessos_perfil_ok  check (perfil in ('master','comercial','bi','marketing')); end if;
  if not exists (select 1 from pg_constraint where conname = 'convites_perfil_ok') then alter table public.convites add constraint convites_perfil_ok check (perfil in ('master','comercial','bi','marketing')); end if;
end $$;

create or replace function public.meu_perfil() returns text
language sql stable security definer set search_path = public as $$
  select perfil from public.acessos where user_id = auth.uid();
$$;

-- o usuário pode ver o módulo? (admin sempre; master todos; demais só o do perfil)
create or replace function public.pode(p_modulo text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or coalesce((select case perfil
    when 'master' then true
    when 'comercial' then p_modulo = 'planejador'
    when 'bi' then p_modulo = 'analise'
    when 'marketing' then p_modulo = 'social'
    else false end from public.acessos where user_id = auth.uid()), false);
$$;

-- convite leva o perfil para o acesso
create or replace function public.criar_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_pub text; v_perfil text;
begin
  insert into public.perfis (id, email) values (new.id, new.email) on conflict (id) do nothing;
  select publisher_id, perfil into v_pub, v_perfil from public.convites where email = lower(new.email);
  if v_pub is not null then
    insert into public.acessos (user_id, publisher_id, perfil) values (new.id, v_pub, coalesce(v_perfil, 'master'))
      on conflict (user_id) do update set publisher_id = excluded.publisher_id, perfil = excluded.perfil, concedido_em = now();
    delete from public.convites where email = lower(new.email);
  end if;
  return new;
end; $$;

-- dados de cada módulo: só para quem tem o perfil
drop policy if exists propostas_ler     on public.propostas;
drop policy if exists propostas_criar   on public.propostas;
drop policy if exists propostas_editar  on public.propostas;
drop policy if exists propostas_excluir on public.propostas;
create policy propostas_ler     on public.propostas for select using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('planejador')));
create policy propostas_criar   on public.propostas for insert with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('planejador')));
create policy propostas_editar  on public.propostas for update using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('planejador')))
  with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('planejador')));
create policy propostas_excluir on public.propostas for delete using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('planejador')));

drop policy if exists analise_ler on public.analise_bases;
create policy analise_ler on public.analise_bases for select using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('analise')));
drop policy if exists social_ler on public.social_bases;
create policy social_ler on public.social_bases for select using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('social')));

-- tela de login: módulos contratados
create or replace function public.marca_publica(p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('nome', dados->>'nome', 'marca', coalesce(dados->'marca', '{}'::jsonb), 'modulo', coalesce(dados->>'modulo', 'planejador'),
    'modulos', coalesce(dados->'modulos', jsonb_build_array(coalesce(dados->>'modulo', 'planejador'))))
  from public.publishers where id = p_id;
$$;
grant execute on function public.marca_publica(text) to anon, authenticated;

-- ---------- equipe: o master gerencia o time do próprio cliente ----------
create or replace function public.eh_master() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select perfil = 'master' from public.acessos where user_id = auth.uid()), false);
$$;

create or replace function public.equipe_listar() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_pub text := public.meu_publisher();
begin
  if not public.eh_master() then raise exception 'Só o perfil Master gerencia a equipe'; end if;
  return jsonb_build_object(
    'usuarios', coalesce((select jsonb_agg(jsonb_build_object('id', a.user_id, 'email', p.email, 'nome', p.nome, 'perfil', a.perfil, 'desde', a.concedido_em) order by p.email)
      from public.acessos a join public.perfis p on p.id = a.user_id where a.publisher_id = v_pub), '[]'::jsonb),
    'convites', coalesce((select jsonb_agg(jsonb_build_object('email', c.email, 'perfil', c.perfil, 'em', c.criado_em) order by c.criado_em desc)
      from public.convites c where c.publisher_id = v_pub), '[]'::jsonb));
end; $$;

create or replace function public.equipe_convidar(p_email text, p_perfil text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_pub text := public.meu_publisher(); v_email text := lower(trim(p_email)); v_user uuid; v_admin boolean; v_outro text;
begin
  if not public.eh_master() then raise exception 'Só o perfil Master convida a equipe'; end if;
  if p_perfil not in ('master','comercial','bi','marketing') then raise exception 'Perfil inválido'; end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'E-mail inválido'; end if;
  select id, admin into v_user, v_admin from public.perfis where lower(email) = v_email;
  if v_user is not null then
    if v_admin then raise exception 'Esse e-mail pertence à equipe SmarTree'; end if;
    select publisher_id into v_outro from public.acessos where user_id = v_user;
    if v_outro is not null and v_outro <> v_pub then raise exception 'Esse e-mail já tem acesso a outra empresa na SmarTree'; end if;
    insert into public.acessos (user_id, publisher_id, perfil) values (v_user, v_pub, p_perfil)
      on conflict (user_id) do update set perfil = excluded.perfil;
    return jsonb_build_object('ok', true, 'jaTemConta', true);
  end if;
  insert into public.convites (email, publisher_id, perfil) values (v_email, v_pub, p_perfil)
    on conflict (email) do update set publisher_id = excluded.publisher_id, perfil = excluded.perfil, criado_em = now()
    where public.convites.publisher_id = v_pub;
  if not exists (select 1 from public.convites where email = v_email and publisher_id = v_pub) then raise exception 'Esse e-mail já tem convite de outra empresa'; end if;
  return jsonb_build_object('ok', true, 'jaTemConta', false);
end; $$;

create or replace function public.equipe_perfil(p_user uuid, p_perfil text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_master() then raise exception 'Só o perfil Master altera perfis'; end if;
  if p_perfil not in ('master','comercial','bi','marketing') then raise exception 'Perfil inválido'; end if;
  if p_user = auth.uid() then raise exception 'Você não pode alterar o próprio perfil'; end if;
  update public.acessos set perfil = p_perfil where user_id = p_user and publisher_id = public.meu_publisher();
  if not found then raise exception 'Usuário não encontrado na sua equipe'; end if;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.equipe_remover(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_master() then raise exception 'Só o perfil Master remove acessos'; end if;
  if p_user = auth.uid() then raise exception 'Você não pode remover o próprio acesso'; end if;
  delete from public.acessos where user_id = p_user and publisher_id = public.meu_publisher();
  if not found then raise exception 'Usuário não encontrado na sua equipe'; end if;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.equipe_cancelar_convite(p_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_master() then raise exception 'Só o perfil Master cancela convites'; end if;
  delete from public.convites where email = lower(trim(p_email)) and publisher_id = public.meu_publisher();
  return jsonb_build_object('ok', found);
end; $$;

revoke all on function public.equipe_listar() from public;
revoke all on function public.equipe_convidar(text, text) from public;
revoke all on function public.equipe_perfil(uuid, text) from public;
revoke all on function public.equipe_remover(uuid) from public;
revoke all on function public.equipe_cancelar_convite(text) from public;
grant execute on function public.equipe_listar(), public.equipe_convidar(text, text), public.equipe_perfil(uuid, text), public.equipe_remover(uuid), public.equipe_cancelar_convite(text) to authenticated;
grant execute on function public.meu_perfil(), public.pode(text), public.eh_master() to authenticated;

-- ---------- primeiro administrador ----------
-- Depois de entrar no site uma vez com o seu e-mail, rode (troque o e-mail):
-- update public.perfis set admin = true where email = 'seu@email.com';

-- SmarTree · Influenciadores (piloto): cadastro, cupons, campanhas com hashtags, posts coletados e vendas por cupom.
-- Vendido junto com o Social Listening: o mesmo script do Google que coleta o Instagram do publisher
-- busca a lista de influenciadores (influ_lista) e envia os posts de cada um (influ_importar).
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Requer as migrações 005, 007 e 014.

-- perfil Marketing passa a usar também o módulo de influenciadores
create or replace function public.pode(p_modulo text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or coalesce((select case perfil
    when 'master' then true
    when 'comercial' then p_modulo = 'planejador'
    when 'bi' then p_modulo = 'analise'
    when 'marketing' then p_modulo in ('social','influenciadores')
    when 'tecnico' then p_modulo = 'servicos'
    else false end from public.acessos where user_id = auth.uid()), false);
$$;

-- influenciadores cadastrados pelo publisher (a marca)
create table if not exists public.influ_influenciadores (
  id            uuid primary key default gen_random_uuid(),
  publisher_id  text not null references public.publishers(id) on delete cascade,
  nome          text not null check (length(nome) between 1 and 120),
  instagram     text not null check (instagram ~ '^[a-z0-9._]{1,30}$'),
  email         text,
  telefone      text,
  cupom         text not null check (cupom ~ '^[A-Z0-9_-]{2,40}$'),
  desconto      text,                         -- como aparece para o cliente final: "10%", "R$ 20"
  comissao_pct  numeric(5,2) not null default 0 check (comissao_pct between 0 and 100),
  status        text not null default 'ativo' check (status in ('ativo','pausado')),
  obs           text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (publisher_id, instagram),
  unique (publisher_id, cupom)
);

-- campanhas: período, hashtags e menção que contam como entrega, mínimo de posts e participantes
create table if not exists public.influ_campanhas (
  id             uuid primary key default gen_random_uuid(),
  publisher_id   text not null references public.publishers(id) on delete cascade,
  nome           text not null check (length(nome) between 1 and 120),
  inicio         date not null,
  fim            date not null,
  hashtags       text[] not null default '{}',   -- sem o #, em minúsculas
  mencao         text,                            -- @ da marca, sem o @
  exige_cupom    boolean not null default false,  -- o post precisa citar o cupom do influenciador
  posts_minimos  int not null default 1 check (posts_minimos between 1 and 50),
  participantes  uuid[] not null default '{}',    -- ids de influ_influenciadores
  briefing       text,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  check (fim >= inicio)
);

-- posts coletados dos perfis dos influenciadores (API oficial da Meta, Business Discovery)
create table if not exists public.influ_posts (
  publisher_id  text not null references public.publishers(id) on delete cascade,
  instagram     text not null,
  post_id       text not null,
  dia           date not null,
  hora          int,
  tipo          text,
  legenda       text,
  curt          int,
  coment        int,
  views         int,
  link          text,
  thumb         text,
  coletado_em   timestamptz not null default now(),
  primary key (publisher_id, post_id)
);
create index if not exists influ_posts_perfil on public.influ_posts (publisher_id, instagram, dia);

-- perfil de cada influenciador na última coleta (seguidores, publicações)
create table if not exists public.influ_perfis (
  publisher_id  text not null references public.publishers(id) on delete cascade,
  instagram     text not null,
  dados         jsonb not null default '{}'::jsonb,
  erro          text,
  coletado_em   timestamptz not null default now(),
  primary key (publisher_id, instagram)
);

-- vendas com cupom, importadas da planilha de pedidos da loja (um registro por pedido)
create table if not exists public.influ_vendas (
  publisher_id   text not null references public.publishers(id) on delete cascade,
  pedido         text not null,
  dia            date not null,
  cupom          text not null,
  valor_centavos bigint not null default 0,
  importado_em   timestamptz not null default now(),
  primary key (publisher_id, pedido)
);
create index if not exists influ_vendas_cupom on public.influ_vendas (publisher_id, cupom, dia);

-- segurança: cada publisher só vê e mexe no que é dele, com o módulo liberado no perfil
do $$ declare t text; begin
  foreach t in array array['influ_influenciadores','influ_campanhas','influ_posts','influ_perfis','influ_vendas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_ler', t);
    execute format('drop policy if exists %I on public.%I', t || '_gravar', t);
    execute format('create policy %I on public.%I for select using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode(''influenciadores'')))', t || '_ler', t);
    execute format('create policy %I on public.%I for all using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode(''influenciadores''))) with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode(''influenciadores'')))', t || '_gravar', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- o script do Google pede a lista de @ dos influenciadores ativos (com o código de integração do publisher)
create or replace function public.influ_lista(p_publisher text, p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_token is null or length(p_token) < 20 or not exists (select 1 from public.integracoes where publisher_id = p_publisher and token = p_token) then
    raise exception 'Código de integração inválido para %', p_publisher;
  end if;
  return coalesce((select jsonb_agg(instagram order by instagram) from public.influ_influenciadores where publisher_id = p_publisher and status = 'ativo'), '[]'::jsonb);
end; $$;
revoke all on function public.influ_lista(text, text) from public;
grant execute on function public.influ_lista(text, text) to anon, authenticated;

-- o script envia o perfil e as publicações recentes de um influenciador (ou o erro da coleta)
create or replace function public.influ_importar(p_publisher text, p_token text, p_handle text, p_perfil jsonb, p_posts jsonb, p_erro text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k text := lower(regexp_replace(coalesce(p_handle, ''), '^@+', '')); n int := 0;
begin
  if p_token is null or length(p_token) < 20 or not exists (select 1 from public.integracoes where publisher_id = p_publisher and token = p_token) then
    raise exception 'Código de integração inválido para %', p_publisher;
  end if;
  if not exists (select 1 from public.influ_influenciadores where publisher_id = p_publisher and instagram = k) then
    raise exception 'Influenciador @% não está cadastrado', k;
  end if;
  insert into public.influ_perfis (publisher_id, instagram, dados, erro, coletado_em)
    values (p_publisher, k, coalesce(p_perfil, '{}'::jsonb), p_erro, now())
    on conflict (publisher_id, instagram) do update
      set dados = case when p_erro is null then excluded.dados else public.influ_perfis.dados end, erro = p_erro, coletado_em = now();
  if p_erro is null then
    insert into public.influ_posts (publisher_id, instagram, post_id, dia, hora, tipo, legenda, curt, coment, views, link, thumb, coletado_em)
    select p_publisher, k, e->>'id', (e->>'dia')::date, nullif(e->>'hora','')::int, e->>'tipo', left(e->>'legenda', 2200),
           nullif(e->>'curt','')::int, nullif(e->>'coment','')::int, nullif(e->>'views','')::int, e->>'link', e->>'thumb', now()
      from jsonb_array_elements(coalesce(p_posts, '[]'::jsonb)) e
     where coalesce(e->>'id','') <> '' and coalesce(e->>'dia','') ~ '^\d{4}-\d{2}-\d{2}$'
    on conflict (publisher_id, post_id) do update
      set curt = excluded.curt, coment = excluded.coment, views = excluded.views, legenda = excluded.legenda, thumb = excluded.thumb, coletado_em = now();
    get diagnostics n = row_count;
  end if;
  return jsonb_build_object('ok', true, 'perfil', k, 'posts', n);
end; $$;
revoke all on function public.influ_importar(text, text, text, jsonb, jsonb, text) from public;
grant execute on function public.influ_importar(text, text, text, jsonb, jsonb, text) to anon, authenticated;


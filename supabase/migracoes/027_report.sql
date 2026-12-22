-- SmarTree · Report: campanhas do Google Ad Manager (um pedido = uma campanha), atualizadas todo dia
-- O relatório agendado "SmarTree - Campanhas diárias" chega por e-mail, o Apps Script lê o CSV e envia as linhas
-- para report_importar (mesmo código de integração da Análise de receita).
-- Novo perfil "cliente": o anunciante entra na plataforma do publisher e vê só as campanhas liberadas para ele.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Pode ser executado de novo sem perder dados.

-- 1) linhas diárias por item de linha
create table if not exists public.report_linhas (
  publisher_id   text not null references public.publishers(id) on delete cascade,
  dia            date not null,
  anunciante_id  text not null,
  anunciante     text not null default '',
  pedido_id      text not null,
  pedido         text not null default '',
  item_id        text not null,
  item           text not null default '',
  pedido_ini     date,
  pedido_fim     date,          -- 9999-12-31 = sem data de término
  tipo           text not null default '',
  imps           bigint not null default 0,
  cliques        bigint not null default 0,
  visiveis       bigint,
  mensuraveis    bigint,
  primary key (publisher_id, dia, item_id)
);
create index if not exists report_linhas_pedido on public.report_linhas (publisher_id, pedido_id, dia);
create index if not exists report_linhas_anunciante on public.report_linhas (publisher_id, anunciante_id);
alter table public.report_linhas enable row level security;
drop policy if exists report_linhas_admin on public.report_linhas;
create policy report_linhas_admin on public.report_linhas for all using (public.eh_admin()) with check (public.eh_admin());
grant select, insert, update, delete on public.report_linhas to authenticated;
grant select, insert, update, delete on public.report_linhas to service_role;

-- 2) quem do cliente (anunciante/agência) vê o quê
create table if not exists public.report_clientes (
  publisher_id   text not null references public.publishers(id) on delete cascade,
  email          text not null,
  nome           text not null default '',
  anunciantes    text[] not null default '{}',   -- IDs de anunciante: vê todas as campanhas deles, inclusive as futuras
  pedidos        text[] not null default '{}',   -- IDs de pedido liberados um a um
  criado_em      timestamptz not null default now(),
  primary key (publisher_id, email)
);
alter table public.report_clientes enable row level security;
drop policy if exists report_clientes_admin on public.report_clientes;
create policy report_clientes_admin on public.report_clientes for all using (public.eh_admin()) with check (public.eh_admin());
grant select, insert, update, delete on public.report_clientes to authenticated;
grant select, insert, update, delete on public.report_clientes to service_role;

-- 3) perfil "cliente" (só o Report)
alter table public.acessos  drop constraint if exists acessos_perfil_ok;
alter table public.convites drop constraint if exists convites_perfil_ok;
alter table public.acessos  add constraint acessos_perfil_ok  check (perfil in ('master','comercial','bi','marketing','tecnico','cliente'));
alter table public.convites add constraint convites_perfil_ok check (perfil in ('master','comercial','bi','marketing','tecnico','cliente'));

create or replace function public.pode(p_modulo text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or coalesce((select case perfil
    when 'master' then true
    when 'comercial' then p_modulo = 'planejador'
    when 'bi' then p_modulo = 'analise'
    when 'marketing' then p_modulo = 'social'
    when 'tecnico' then p_modulo = 'servicos'
    when 'cliente' then p_modulo = 'report'
    else false end from public.acessos where user_id = auth.uid()), false);
$$;

-- o cliente não lê a configuração do publisher (preços, inventário): a tela usa marca_publica
drop policy if exists publishers_ler on public.publishers;
create policy publishers_ler on public.publishers for select using (
  public.eh_admin() or (id = public.meu_publisher() and coalesce(public.meu_perfil(), '') <> 'cliente'));

-- equipe do publisher (master) não convida nem promove para "cliente": isso é feito no Report › Acessos
create or replace function public.equipe_convidar(p_email text, p_perfil text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_pub text := public.meu_publisher(); v_email text := lower(trim(p_email)); v_user uuid; v_admin boolean; v_outro text;
begin
  if not public.eh_master() then raise exception 'Só o perfil Master convida a equipe'; end if;
  if p_perfil not in ('master','comercial','bi','marketing','tecnico') then raise exception 'Perfil inválido'; end if;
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

-- 4) quem gerencia o Report de um publisher: admin SmarTree ou master daquele publisher
create or replace function public.report_gestor(p_publisher text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or (p_publisher = public.meu_publisher() and public.eh_master());
$$;

-- linhas que o usuário atual pode ver
create or replace function public.report_visivel(p_publisher text, p_anunciante text, p_pedido text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.report_gestor(p_publisher) or exists (
    select 1 from public.report_clientes c join public.perfis p on lower(p.email) = c.email
    join public.acessos a on a.user_id = p.id and a.publisher_id = c.publisher_id and a.perfil = 'cliente'
    where p.id = auth.uid() and c.publisher_id = p_publisher and (p_anunciante = any(c.anunciantes) or p_pedido = any(c.pedidos)));
$$;

-- 5) importação: [dia, anunciante_id, anunciante, pedido_id, pedido, item_id, item, pedido_ini, pedido_fim, tipo, imps, cliques, visiveis, mensuraveis]
create or replace function public.report_importar(p_publisher text, p_token text, p_linhas jsonb, p_origem text default 'Planilha Google')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not public.eh_admin() and (p_token is null or length(p_token) < 20 or not exists (select 1 from public.integracoes where publisher_id = p_publisher and token = p_token)) then
    raise exception 'Código de integração inválido para %', p_publisher;
  end if;
  if jsonb_typeof(p_linhas) <> 'array' then raise exception 'p_linhas precisa ser uma lista'; end if;
  insert into public.report_linhas as r (publisher_id, dia, anunciante_id, anunciante, pedido_id, pedido, item_id, item, pedido_ini, pedido_fim, tipo, imps, cliques, visiveis, mensuraveis)
  select distinct on ((l->>0), (l->>5)) p_publisher, (l->>0)::date, l->>1, coalesce(l->>2, ''), l->>3, coalesce(l->>4, ''), l->>5, coalesce(l->>6, ''),
    case when (l->>7) ~ '^\d{4}-\d{2}-\d{2}$' then (l->>7)::date end, case when (l->>8) ~ '^\d{4}-\d{2}-\d{2}$' then (l->>8)::date end,
    coalesce(l->>9, ''), coalesce((l->>10)::bigint, 0), coalesce((l->>11)::bigint, 0), (l->>12)::bigint, (l->>13)::bigint
  from jsonb_array_elements(p_linhas) l
  where jsonb_typeof(l) = 'array' and (l->>0) ~ '^\d{4}-\d{2}-\d{2}$' and coalesce(l->>3, '0') <> '0' and coalesce(l->>5, '0') <> '0'
  on conflict (publisher_id, dia, item_id) do update set anunciante_id = excluded.anunciante_id, anunciante = excluded.anunciante, pedido_id = excluded.pedido_id,
    pedido = excluded.pedido, item = excluded.item, pedido_ini = excluded.pedido_ini, pedido_fim = excluded.pedido_fim, tipo = excluded.tipo,
    imps = excluded.imps, cliques = excluded.cliques, visiveis = excluded.visiveis, mensuraveis = excluded.mensuraveis;
  get diagnostics v_n = row_count;
  update public.integracoes set config = config || jsonb_build_object('reportAtualizacao', now(), 'reportRegistros', v_n, 'reportOrigem', p_origem) where publisher_id = p_publisher;
  return jsonb_build_object('ok', true, 'recebidos', jsonb_array_length(p_linhas), 'gravados', v_n);
end; $$;
revoke all on function public.report_importar(text, text, jsonb, text) from public;
grant execute on function public.report_importar(text, text, jsonb, text) to anon, authenticated;

-- 6) leitura: campanhas com entrega no período (consolidado por pedido)
create or replace function public.report_campanhas(p_publisher text, p_ini date, p_fim date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not (public.report_gestor(p_publisher) or (p_publisher = public.meu_publisher() and public.pode('report'))) then raise exception 'Sem acesso ao Report'; end if;
  select coalesce(jsonb_agg(x order by x->>'imps' desc), '[]'::jsonb) into v from (
    select jsonb_build_object('pedido_id', pedido_id, 'pedido', max(pedido), 'anunciante_id', max(anunciante_id), 'anunciante', max(anunciante),
      'ini', min(pedido_ini), 'fim', max(pedido_fim), 'imps', sum(imps), 'cliques', sum(cliques), 'visiveis', sum(visiveis), 'mensuraveis', sum(mensuraveis),
      'dias', count(distinct dia) filter (where imps > 0), 'ultimo', max(dia) filter (where imps > 0), 'itens', count(distinct item_id),
      'ultimo_geral', (select max(dia) from public.report_linhas u where u.publisher_id = p_publisher and u.pedido_id = r.pedido_id and u.imps > 0)) x
    from public.report_linhas r
    where publisher_id = p_publisher and dia between p_ini and p_fim and public.report_visivel(p_publisher, anunciante_id, pedido_id)
    group by pedido_id having sum(imps) > 0) t;
  return jsonb_build_object('campanhas', v, 'atualizado', (select max(dia) from public.report_linhas where publisher_id = p_publisher),
    'primeiro', (select min(dia) from public.report_linhas where publisher_id = p_publisher));
end; $$;
grant execute on function public.report_campanhas(text, date, date) to authenticated;

-- detalhe de uma campanha: dia a dia e por item de linha
create or replace function public.report_campanha(p_publisher text, p_pedido text, p_ini date, p_fim date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_an text;
begin
  if not (public.report_gestor(p_publisher) or (p_publisher = public.meu_publisher() and public.pode('report'))) then raise exception 'Sem acesso ao Report'; end if;
  select anunciante_id into v_an from public.report_linhas where publisher_id = p_publisher and pedido_id = p_pedido limit 1;
  if v_an is null or not public.report_visivel(p_publisher, v_an, p_pedido) then raise exception 'Campanha não encontrada'; end if;
  return jsonb_build_object(
    'dias', coalesce((select jsonb_agg(jsonb_build_array(dia, i, c, vi, me) order by dia) from (
      select dia, sum(imps) i, sum(cliques) c, sum(visiveis) vi, sum(mensuraveis) me from public.report_linhas
      where publisher_id = p_publisher and pedido_id = p_pedido and dia between p_ini and p_fim group by dia) d), '[]'::jsonb),
    'itens', coalesce((select jsonb_agg(jsonb_build_array(item, i, c, vi, me) order by i desc) from (
      select max(item) item, sum(imps) i, sum(cliques) c, sum(visiveis) vi, sum(mensuraveis) me from public.report_linhas
      where publisher_id = p_publisher and pedido_id = p_pedido and dia between p_ini and p_fim group by item_id having sum(imps) > 0) t), '[]'::jsonb));
end; $$;
grant execute on function public.report_campanha(text, text, date, date) to authenticated;

-- 7) acessos de clientes (gestor do publisher)
create or replace function public.report_anunciantes(p_publisher text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.report_gestor(p_publisher) then raise exception 'Só o perfil Master gerencia os acessos'; end if;
  return jsonb_build_object(
    'anunciantes', coalesce((select jsonb_agg(jsonb_build_object('id', anunciante_id, 'nome', nome) order by nome) from (
      select anunciante_id, max(anunciante) nome from public.report_linhas where publisher_id = p_publisher group by anunciante_id) a), '[]'::jsonb),
    'pedidos', coalesce((select jsonb_agg(jsonb_build_object('id', pedido_id, 'nome', nome, 'anunciante_id', an, 'ultimo', ult) order by ult desc) from (
      select pedido_id, max(pedido) nome, max(anunciante_id) an, max(dia) ult from public.report_linhas where publisher_id = p_publisher group by pedido_id) p), '[]'::jsonb),
    'clientes', coalesce((select jsonb_agg(jsonb_build_object('email', c.email, 'nome', c.nome, 'anunciantes', c.anunciantes, 'pedidos', c.pedidos, 'criado_em', c.criado_em,
        'ativo', exists (select 1 from public.perfis p join public.acessos a on a.user_id = p.id where lower(p.email) = c.email and a.publisher_id = p_publisher and a.perfil = 'cliente')) order by c.nome, c.email)
      from public.report_clientes c where c.publisher_id = p_publisher), '[]'::jsonb));
end; $$;
grant execute on function public.report_anunciantes(text) to authenticated;

create or replace function public.report_cliente_salvar(p_publisher text, p_email text, p_nome text, p_anunciantes text[], p_pedidos text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(p_email)); v_user uuid; v_admin boolean; v_outro text; v_perfil text;
begin
  if not public.report_gestor(p_publisher) then raise exception 'Só o perfil Master gerencia os acessos'; end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'E-mail inválido'; end if;
  if coalesce(array_length(p_anunciantes, 1), 0) + coalesce(array_length(p_pedidos, 1), 0) = 0 then raise exception 'Escolha ao menos um anunciante ou uma campanha'; end if;
  select id, admin into v_user, v_admin from public.perfis where lower(email) = v_email;
  if v_user is not null then
    if v_admin then raise exception 'Esse e-mail pertence à equipe SmarTree'; end if;
    select publisher_id, perfil into v_outro, v_perfil from public.acessos where user_id = v_user;
    if v_outro is not null and v_outro <> p_publisher then raise exception 'Esse e-mail já tem acesso a outra empresa na SmarTree'; end if;
    if v_perfil is not null and v_perfil <> 'cliente' then raise exception 'Esse e-mail é da equipe do publisher; use outro e-mail para o acesso de cliente'; end if;
    insert into public.acessos (user_id, publisher_id, perfil) values (v_user, p_publisher, 'cliente') on conflict (user_id) do nothing;
  else
    insert into public.convites (email, publisher_id, perfil) values (v_email, p_publisher, 'cliente')
      on conflict (email) do update set criado_em = now() where public.convites.publisher_id = p_publisher;
    if not exists (select 1 from public.convites where email = v_email and publisher_id = p_publisher) then raise exception 'Esse e-mail já tem convite de outra empresa'; end if;
  end if;
  insert into public.report_clientes (publisher_id, email, nome, anunciantes, pedidos) values (p_publisher, v_email, coalesce(trim(p_nome), ''), coalesce(p_anunciantes, '{}'), coalesce(p_pedidos, '{}'))
    on conflict (publisher_id, email) do update set nome = excluded.nome, anunciantes = excluded.anunciantes, pedidos = excluded.pedidos;
  return jsonb_build_object('ok', true, 'jaTemConta', v_user is not null);
end; $$;
grant execute on function public.report_cliente_salvar(text, text, text, text[], text[]) to authenticated;

create or replace function public.report_cliente_remover(p_publisher text, p_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(p_email));
begin
  if not public.report_gestor(p_publisher) then raise exception 'Só o perfil Master gerencia os acessos'; end if;
  delete from public.report_clientes where publisher_id = p_publisher and email = v_email;
  delete from public.acessos a using public.perfis p where p.id = a.user_id and lower(p.email) = v_email and a.publisher_id = p_publisher and a.perfil = 'cliente';
  delete from public.convites where email = v_email and publisher_id = p_publisher and perfil = 'cliente';
  return jsonb_build_object('ok', true);
end; $$;
grant execute on function public.report_cliente_remover(text, text) to authenticated;

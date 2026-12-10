-- SmarTree · módulo Serviços (ordens de serviço e orçamentos) · primeiro cliente: RD Manutenção Predial
-- Novo perfil "tecnico": vê e gera OS e orçamentos; não muda status, não exclui e não vê análises.
-- Master (e admin) faz tudo. As regras valem no banco, não só na tela.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Não altera os dados existentes.

-- 1) perfil técnico
alter table public.acessos  drop constraint if exists acessos_perfil_ok;
alter table public.convites drop constraint if exists convites_perfil_ok;
alter table public.acessos  add constraint acessos_perfil_ok  check (perfil in ('master','comercial','bi','marketing','tecnico'));
alter table public.convites add constraint convites_perfil_ok check (perfil in ('master','comercial','bi','marketing','tecnico'));

create or replace function public.pode(p_modulo text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or coalesce((select case perfil
    when 'master' then true
    when 'comercial' then p_modulo = 'planejador'
    when 'bi' then p_modulo = 'analise'
    when 'marketing' then p_modulo = 'social'
    when 'tecnico' then p_modulo = 'servicos'
    else false end from public.acessos where user_id = auth.uid()), false);
$$;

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

create or replace function public.equipe_perfil(p_user uuid, p_perfil text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_master() then raise exception 'Só o perfil Master altera perfis'; end if;
  if p_perfil not in ('master','comercial','bi','marketing','tecnico') then raise exception 'Perfil inválido'; end if;
  if p_user = auth.uid() then raise exception 'Você não pode alterar o próprio perfil'; end if;
  update public.acessos set perfil = p_perfil where user_id = p_user and publisher_id = public.meu_publisher();
  if not found then raise exception 'Usuário não encontrado na sua equipe'; end if;
  return jsonb_build_object('ok', true);
end; $$;

-- 2) ordens de serviço e orçamentos (uma tabela, campo tipo)
create table if not exists public.servicos (
  id            uuid primary key default gen_random_uuid(),
  publisher_id  text not null references public.publishers(id) on delete cascade,
  tipo          text not null check (tipo in ('os','orc')),
  numero        integer not null,
  status        text not null check (status in ('aberto','resolvido','enviado','aprovado','executado')),
  dados         jsonb not null default '{}'::jsonb,
  assin_tecnico     text,
  assin_contratante text,
  valor_centavos    bigint not null default 0 check (valor_centavos >= 0),
  email_enviado     boolean not null default false,
  email_em          timestamptz,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  criado_por    uuid default auth.uid(),
  unique (publisher_id, tipo, numero)
);
create index if not exists servicos_pub on public.servicos (publisher_id, tipo, criado_em desc);

-- número sequencial por cliente e tipo; técnico não muda status nem número
create or replace function public.servicos_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext(new.publisher_id || new.tipo));
    select coalesce(max(numero), 0) + 1 into new.numero from public.servicos where publisher_id = new.publisher_id and tipo = new.tipo;
    new.status := case when new.tipo = 'os' then 'aberto' else 'enviado' end;
    new.criado_por := auth.uid(); new.criado_em := now();
  else
    new.numero := old.numero; new.tipo := old.tipo; new.publisher_id := old.publisher_id; new.criado_em := old.criado_em; new.criado_por := old.criado_por;
    if new.status <> old.status and not (public.eh_admin() or public.eh_master()) then raise exception 'Só o perfil Master muda o status'; end if;
  end if;
  if (new.tipo = 'os' and new.status not in ('aberto','resolvido')) or (new.tipo = 'orc' and new.status not in ('enviado','aprovado','executado')) then raise exception 'Status inválido'; end if;
  new.atualizado_em := now();
  return new;
end; $$;
drop trigger if exists servicos_antes on public.servicos;
create trigger servicos_antes before insert or update on public.servicos for each row execute function public.servicos_antes();

alter table public.servicos enable row level security;
grant select, insert, update, delete on public.servicos to authenticated;
drop policy if exists servicos_ler on public.servicos;
drop policy if exists servicos_criar on public.servicos;
drop policy if exists servicos_editar on public.servicos;
drop policy if exists servicos_excluir on public.servicos;
create policy servicos_ler     on public.servicos for select using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('servicos')));
create policy servicos_criar   on public.servicos for insert with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('servicos')));
create policy servicos_editar  on public.servicos for update using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('servicos')))
  with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('servicos')));
create policy servicos_excluir on public.servicos for delete using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.eh_master()));

-- 3) configurações do módulo por cliente (e-mail que recebe as cópias, cidade e rodapé dos documentos)
create table if not exists public.servicos_config (
  publisher_id  text primary key references public.publishers(id) on delete cascade,
  email_empresa text check (email_empresa is null or email_empresa ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  cidade        text not null default 'São Paulo',
  rodape        text,
  atualizado_em timestamptz not null default now()
);
alter table public.servicos_config enable row level security;
grant select, insert, update on public.servicos_config to authenticated;
drop policy if exists servicos_config_ler on public.servicos_config;
drop policy if exists servicos_config_gravar on public.servicos_config;
drop policy if exists servicos_config_editar on public.servicos_config;
create policy servicos_config_ler    on public.servicos_config for select using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('servicos')));
create policy servicos_config_gravar on public.servicos_config for insert with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.eh_master()));
create policy servicos_config_editar on public.servicos_config for update using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.eh_master()))
  with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.eh_master()));

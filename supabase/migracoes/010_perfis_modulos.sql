-- SmarTree · produto combinado: vários módulos por cliente e perfis de acesso por usuário
-- Perfis: master (vê tudo o que o cliente contratou e gerencia o time), comercial (Planejador de propostas),
--         bi (Análise de receita) e marketing (Social listening).
-- O isolamento vale no banco: um usuário só lê os dados dos módulos do próprio perfil.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Usuários atuais viram master (nada muda para eles).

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

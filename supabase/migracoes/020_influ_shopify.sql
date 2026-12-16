-- SmarTree · Influenciadores: conexão com a Shopify (vendas por cupom automáticas).
-- O serviço shopify.smartree.com.br guarda aqui o acesso da loja e grava os pedidos com cupom em influ_vendas.
-- A chave de acesso da loja só é lida pelo serviço (chave secreta do Supabase); a tela vê só o status.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Requer a migração 016.

create table if not exists public.influ_shopify (
  id             uuid primary key default gen_random_uuid(),
  shop           text not null unique check (shop ~ '^[a-z0-9][a-z0-9-]*\.myshopify\.com$'),
  publisher_id   text unique references public.publishers(id) on delete set null,
  status         text not null default 'pendente' check (status in ('pendente','conectada','desconectada')),
  token          text,
  refresh_token  text,
  expira_em      timestamptz,
  escopos        text,
  conectada_em   timestamptz,
  ultima_sync    timestamptz,
  pedidos_sync   int,
  erro           text,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
alter table public.influ_shopify enable row level security;
-- sem políticas: ninguém lê a tabela pela API pública, só o serviço (chave secreta) e as funções abaixo
revoke all on public.influ_shopify from anon, authenticated;

-- origem do pedido (planilha ou Shopify), só para informação
alter table public.influ_vendas add column if not exists origem text not null default 'planilha';

-- quem pode mexer na conexão: SmarTree ou o próprio cliente com o módulo
create or replace function public.influ_shopify_pode(p_publisher text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or (p_publisher = public.meu_publisher() and public.pode('influenciadores'));
$$;
grant execute on function public.influ_shopify_pode(text) to authenticated;

-- status para a tela (nunca devolve a chave)
create or replace function public.influ_shopify_status(p_publisher text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.influ_shopify_pode(p_publisher) then null else
    (select jsonb_build_object('shop', shop, 'status', status, 'conectada_em', conectada_em, 'ultima_sync', ultima_sync, 'pedidos_sync', pedidos_sync, 'erro', erro, 'tem_acesso', token is not null)
       from public.influ_shopify where publisher_id = p_publisher) end;
$$;
grant execute on function public.influ_shopify_status(text) to authenticated;

-- o Master informa o endereço da loja (nome.myshopify.com); se a loja já instalou o app, a conexão fica completa na hora
create or replace function public.influ_shopify_vincular(p_publisher text, p_shop text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_shop text := lower(trim(coalesce(p_shop, ''))); r public.influ_shopify;
begin
  if not (public.eh_admin() or (p_publisher = public.meu_publisher() and public.eh_master())) then raise exception 'Só o usuário Master conecta a loja.'; end if;
  v_shop := regexp_replace(regexp_replace(v_shop, '^https?://', ''), '/.*$', '');
  if v_shop !~ '\.myshopify\.com$' then v_shop := v_shop || '.myshopify.com'; end if;
  if v_shop !~ '^[a-z0-9][a-z0-9-]*\.myshopify\.com$' then raise exception 'Informe o endereço interno da loja, no formato nome-da-loja.myshopify.com.'; end if;
  select * into r from public.influ_shopify where shop = v_shop;
  if found and r.publisher_id is not null and r.publisher_id <> p_publisher then raise exception 'Esta loja já está conectada a outra conta. Fale com a SmarTree.'; end if;
  delete from public.influ_shopify where publisher_id = p_publisher and shop <> v_shop and token is null;
  update public.influ_shopify set publisher_id = null, atualizado_em = now() where publisher_id = p_publisher and shop <> v_shop;
  insert into public.influ_shopify (shop, publisher_id) values (v_shop, p_publisher)
    on conflict (shop) do update set publisher_id = excluded.publisher_id, atualizado_em = now();
  return public.influ_shopify_status(p_publisher);
end; $$;
grant execute on function public.influ_shopify_vincular(text, text) to authenticated;

-- desliga a conexão do lado da SmarTree (para cortar o acesso de vez, a loja desinstala o app na Shopify)
create or replace function public.influ_shopify_desvincular(p_publisher text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not (public.eh_admin() or (p_publisher = public.meu_publisher() and public.eh_master())) then raise exception 'Só o usuário Master desconecta a loja.'; end if;
  update public.influ_shopify set publisher_id = null, atualizado_em = now() where publisher_id = p_publisher;
  return jsonb_build_object('ok', true);
end; $$;
grant execute on function public.influ_shopify_desvincular(text) to authenticated;

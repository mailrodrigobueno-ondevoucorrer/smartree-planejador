-- SmarTree · Influenciadores: conexão com a Nuvemshop (vendas por cupom automáticas).
-- O serviço integra.smartree.com.br guarda aqui o acesso da loja e grava os pedidos com cupom em influ_vendas.
-- O token da loja só é lido pelo serviço (chave secreta do Supabase); a tela vê só o status.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Requer as migrações 016 e 020.

create table if not exists public.influ_nuvemshop (
  id            uuid primary key default gen_random_uuid(),
  store_id      text not null unique check (store_id ~ '^[0-9]{1,20}$'),
  publisher_id  text unique references public.publishers(id) on delete set null,
  status        text not null default 'conectada' check (status in ('conectada','desconectada')),
  token         text,
  escopos       text,
  nome          text,
  dominio       text,
  conectada_em  timestamptz,
  ultima_sync   timestamptz,
  pedidos_sync  int,
  erro          text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.influ_nuvemshop enable row level security;
-- sem políticas: ninguém lê a tabela pela API pública, só o serviço (chave secreta) e as funções abaixo
revoke all on public.influ_nuvemshop from anon, authenticated;

-- só o Master (ou a SmarTree) conecta e desconecta lojas
create or replace function public.influ_integracao_master(p_publisher text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or (p_publisher = public.meu_publisher() and public.eh_master() and public.pode('influenciadores'));
$$;
grant execute on function public.influ_integracao_master(text) to authenticated;

-- status para a tela (nunca devolve o token)
create or replace function public.influ_nuvemshop_status(p_publisher text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.influ_shopify_pode(p_publisher) then null else
    (select jsonb_build_object('store_id', store_id, 'nome', nome, 'dominio', dominio, 'status', status, 'conectada_em', conectada_em,
       'ultima_sync', ultima_sync, 'pedidos_sync', pedidos_sync, 'erro', erro, 'tem_acesso', token is not null)
       from public.influ_nuvemshop where publisher_id = p_publisher) end;
$$;
grant execute on function public.influ_nuvemshop_status(text) to authenticated;

-- desliga a loja do lado da SmarTree (para cortar o acesso de vez, a loja desinstala o app na Nuvemshop)
create or replace function public.influ_nuvemshop_desvincular(p_publisher text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.influ_integracao_master(p_publisher) then raise exception 'Só o usuário Master desconecta a loja.'; end if;
  update public.influ_nuvemshop set publisher_id = null, atualizado_em = now() where publisher_id = p_publisher;
  return jsonb_build_object('ok', true);
end; $$;
grant execute on function public.influ_nuvemshop_desvincular(text) to authenticated;

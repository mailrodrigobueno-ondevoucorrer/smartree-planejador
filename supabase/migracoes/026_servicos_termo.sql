-- SmarTree · Serviços (white label): como cada empresa chama os clientes (Condomínio, Cliente, Unidade, Loja...).
-- Rode uma vez no Supabase: SQL Editor › New query › Run.
alter table public.servicos_config add column if not exists termo_cliente text;
-- a RD já usa "Condomínio"
insert into public.servicos_config (publisher_id, termo_cliente) values ('rd', 'condominio')
on conflict (publisher_id) do update set termo_cliente = coalesce(public.servicos_config.termo_cliente, 'condominio');

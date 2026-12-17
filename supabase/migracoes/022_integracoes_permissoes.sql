-- SmarTree · permissões do serviço de integrações (Shopify e Nuvemshop).
-- Neste projeto do Supabase, tabelas novas não dão acesso automático à chave secreta (papel service_role).
-- Rode uma vez no Supabase: SQL Editor › New query › Run.
grant select, insert, update, delete on public.influ_nuvemshop to service_role;
grant select, insert, update, delete on public.influ_shopify   to service_role;
grant select, insert, update, delete on public.influ_vendas    to service_role;

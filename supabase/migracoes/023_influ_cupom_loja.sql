-- SmarTree · Influenciadores: cupom criado na SmarTree e replicado na loja (Nuvemshop; Shopify depois).
-- O serviço integra.smartree.com.br grava aqui o resultado: {plataforma, id, codigo, em, erro}.
-- Rode uma vez no Supabase: SQL Editor › New query › Run.
alter table public.influ_influenciadores add column if not exists cupom_loja jsonb;
grant select, update on public.influ_influenciadores to service_role;

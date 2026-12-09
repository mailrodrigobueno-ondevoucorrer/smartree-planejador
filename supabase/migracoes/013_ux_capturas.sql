-- SmarTree · módulo UX: guarda a análise da página real (foto e medidas, computador e celular)
-- junto do plano de posições. Rode uma vez no Supabase depois da 012_ux.sql.
alter table public.ux_planos add column if not exists capturas jsonb;

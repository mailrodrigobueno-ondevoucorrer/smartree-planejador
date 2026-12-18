-- SmarTree · Serviços: o cliente avulso digitado na OS ou no orçamento entra sozinho no cadastro de condomínios.
-- Qualquer usuário do módulo pode cadastrar (ao salvar a OS); editar e excluir continua só com o Master.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Requer a migração 024.
drop policy if exists servicos_cond_gravar on public.servicos_condominios;
drop policy if exists servicos_cond_criar on public.servicos_condominios;
drop policy if exists servicos_cond_editar on public.servicos_condominios;
drop policy if exists servicos_cond_excluir on public.servicos_condominios;
create policy servicos_cond_criar on public.servicos_condominios for insert
  with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('servicos')));
create policy servicos_cond_editar on public.servicos_condominios for update
  using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.eh_master()))
  with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.eh_master()));
create policy servicos_cond_excluir on public.servicos_condominios for delete
  using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.eh_master()));

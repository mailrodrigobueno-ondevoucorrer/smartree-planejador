-- SmarTree · Influenciadores: página de inscrição montada pelo cliente (LP).
-- Cada cliente monta a própria página no módulo (banner, título, benefícios, como funciona, perguntas, cor);
-- a página pública única (<cliente>.smartree.com.br/inscricao) lê esse conteúdo.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Requer as migrações 016 e 017.

alter table public.influ_programa add column if not exists pagina jsonb not null default '{}'::jsonb;

-- leitura pública: agora devolve também o conteúdo da página
create or replace function public.influ_programa_publico(p_id text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'nome', p.dados->>'nome', 'marca', coalesce(p.dados->'marca', '{}'::jsonb),
    'programa', case when g.publisher_id is null then null else jsonb_build_object('nome', g.nome, 'texto', g.texto, 'regulamento', g.regulamento, 'aberto', g.aberto, 'pagina', g.pagina) end)
  from public.publishers p left join public.influ_programa g on g.publisher_id = p.id
  where p.id = p_id and coalesce(p.dados->'modulos', '[]'::jsonb) ? 'influenciadores';
$$;
grant execute on function public.influ_programa_publico(text) to anon, authenticated;

-- imagens da página (banner): leitura pública, envio só por quem tem o módulo, na pasta do próprio cliente
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('influ-lp', 'influ-lp', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists influ_lp_enviar on storage.objects;
drop policy if exists influ_lp_trocar on storage.objects;
drop policy if exists influ_lp_apagar on storage.objects;
create policy influ_lp_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'influ-lp' and (public.eh_admin() or ((storage.foldername(name))[1] = public.meu_publisher() and public.eh_master())));
create policy influ_lp_trocar on storage.objects for update to authenticated
  using (bucket_id = 'influ-lp' and (public.eh_admin() or ((storage.foldername(name))[1] = public.meu_publisher() and public.eh_master())));
create policy influ_lp_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'influ-lp' and (public.eh_admin() or ((storage.foldername(name))[1] = public.meu_publisher() and public.eh_master())));

-- só o Master (ou a SmarTree) altera o programa e a página; Marketing continua vendo e aprovando inscrições
drop policy if exists influ_programa_gravar on public.influ_programa;
create policy influ_programa_gravar on public.influ_programa for all
  using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.eh_master()))
  with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.eh_master()));

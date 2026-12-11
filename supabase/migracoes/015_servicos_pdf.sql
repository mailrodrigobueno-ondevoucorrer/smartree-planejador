-- SmarTree · Ordens e orçamentos: guarda o PDF assinado de cada documento para o link no e-mail.
-- Pasta por cliente: servicos-pdf/<publisher_id>/<arquivo>.pdf. Bucket privado; o e-mail leva um link assinado.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('servicos-pdf', 'servicos-pdf', false, 10485760, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = array['application/pdf'];

drop policy if exists servicos_pdf_enviar   on storage.objects;
drop policy if exists servicos_pdf_trocar   on storage.objects;
drop policy if exists servicos_pdf_ler      on storage.objects;
create policy servicos_pdf_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'servicos-pdf' and (public.eh_admin() or ((storage.foldername(name))[1] = public.meu_publisher() and public.pode('servicos'))));
create policy servicos_pdf_trocar on storage.objects for update to authenticated
  using (bucket_id = 'servicos-pdf' and (public.eh_admin() or ((storage.foldername(name))[1] = public.meu_publisher() and public.pode('servicos'))));
create policy servicos_pdf_ler on storage.objects for select to authenticated
  using (bucket_id = 'servicos-pdf' and (public.eh_admin() or ((storage.foldername(name))[1] = public.meu_publisher() and public.pode('servicos'))));

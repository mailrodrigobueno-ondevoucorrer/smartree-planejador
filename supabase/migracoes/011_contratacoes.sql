-- SmarTree · pedidos de contratação vindos do site (smartree.com.br/contratar.html)
-- Qualquer visitante pode ENVIAR um pedido; só administradores leem, alteram ou apagam.
-- O logo vai para um bucket privado; o admin baixa por link temporário.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Não altera nenhuma tabela existente.

create table if not exists public.contratacoes (
  id          uuid primary key default gen_random_uuid(),
  criado_em   timestamptz not null default now(),
  nome        text not null check (char_length(nome) between 3 and 200),
  email       text not null check (char_length(email) between 5 and 200),
  whatsapp    text not null check (char_length(whatsapp) between 8 and 30),
  publisher   text not null check (char_length(publisher) between 2 and 200),
  dominio     text not null check (char_length(dominio) between 3 and 200),
  instagram   text check (instagram is null or char_length(instagram) <= 60),
  tem_gam     boolean not null,
  codigo_rede text check (codigo_rede is null or codigo_rede ~ '^[0-9]{4,15}$'),
  logo_path   text check (logo_path is null or logo_path ~ '^[0-9a-f-]{36}\.(png|jpg|svg|webp)$'),
  modulos     text[] not null check (cardinality(modulos) between 1 and 3 and modulos <@ array['Comercial','BI','Social Listening']),
  valor_ref   text check (valor_ref is null or char_length(valor_ref) <= 120),
  status      text not null default 'nova' check (status in ('nova','em contato','fechada','descartada'))
);

alter table public.contratacoes enable row level security;
grant insert on public.contratacoes to anon, authenticated;
grant select, update, delete on public.contratacoes to authenticated;

drop policy if exists contratacoes_enviar on public.contratacoes;
drop policy if exists contratacoes_admin  on public.contratacoes;
create policy contratacoes_enviar on public.contratacoes for insert to anon, authenticated with check (status = 'nova');
create policy contratacoes_admin  on public.contratacoes for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- logos enviados no formulário: bucket privado, até 5 MB, só imagens
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contratacoes', 'contratacoes', false, 5242880, array['image/png','image/jpeg','image/svg+xml','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists contratacoes_logo_enviar on storage.objects;
drop policy if exists contratacoes_logo_ler    on storage.objects;
drop policy if exists contratacoes_logo_apagar on storage.objects;
create policy contratacoes_logo_enviar on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'contratacoes' and name ~ '^[0-9a-f-]{36}\.(png|jpg|svg|webp)$');
create policy contratacoes_logo_ler    on storage.objects for select to authenticated using (bucket_id = 'contratacoes' and public.eh_admin());
create policy contratacoes_logo_apagar on storage.objects for delete to authenticated using (bucket_id = 'contratacoes' and public.eh_admin());

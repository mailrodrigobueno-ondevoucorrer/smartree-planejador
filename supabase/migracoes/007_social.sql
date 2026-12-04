-- SmarTree · Social Listening: base com os dados coletados das redes (começando pelo Instagram)
-- O script do Google consulta a API oficial da Meta todo dia e envia o perfil e as publicações recentes
-- com o código de integração do publisher (o mesmo da tabela integracoes).
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Requer as migrações 004 e 005.

create table if not exists public.social_bases (
  publisher_id  text primary key references public.publishers(id) on delete cascade,
  dados         jsonb not null default '{}'::jsonb,   -- {redes:{instagram:{perfil, fotos:{dia:{seg,pubs}}, posts:{id:{...}}, coletadoEm}}}
  atualizado_em timestamptz not null default now()
);
alter table public.social_bases enable row level security;
drop policy if exists social_ler   on public.social_bases;
drop policy if exists social_admin on public.social_bases;
create policy social_ler   on public.social_bases for select using (public.eh_admin() or publisher_id = public.meu_publisher());
create policy social_admin on public.social_bases for all    using (public.eh_admin()) with check (public.eh_admin());
grant select, insert, update, delete on public.social_bases to authenticated;

-- recebe a coleta de um dia: perfil (seguidores, publicações) e lista de publicações recentes
-- as publicações são atualizadas pelo id (curtidas e comentários mudam com o tempo); a foto do dia guarda os seguidores
create or replace function public.social_importar(p_publisher text, p_token text, p_rede text, p_dia text, p_perfil jsonb, p_posts jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; r jsonb; v_posts jsonb;
begin
  if p_token is null or length(p_token) < 20 or not exists (select 1 from public.integracoes where publisher_id = p_publisher and token = p_token) then
    raise exception 'Código de integração inválido para %', p_publisher;
  end if;
  if p_rede not in ('instagram','tiktok','facebook') then raise exception 'Rede inválida: %', p_rede; end if;
  if p_dia !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Data inválida: %', p_dia; end if;
  select dados into v from public.social_bases where publisher_id = p_publisher;
  v := coalesce(v, '{}'::jsonb);
  if v->'redes' is null then v := v || '{"redes":{}}'::jsonb; end if;
  r := coalesce(v#>array['redes', p_rede], '{}'::jsonb);
  select coalesce(jsonb_object_agg(e->>'id', e), '{}'::jsonb) into v_posts
    from jsonb_array_elements(coalesce(p_posts, '[]'::jsonb)) e where coalesce(e->>'id', '') <> '';
  r := r || jsonb_build_object(
    'perfil', coalesce(p_perfil, '{}'::jsonb),
    'fotos', coalesce(r->'fotos', '{}'::jsonb) || jsonb_build_object(p_dia, jsonb_build_object('seg', p_perfil->'seguidores', 'pubs', p_perfil->'publicacoes')),
    'posts', coalesce(r->'posts', '{}'::jsonb) || v_posts,
    'coletadoEm', now());
  v := jsonb_set(v, array['redes', p_rede], r, true);
  insert into public.social_bases (publisher_id, dados, atualizado_em) values (p_publisher, v, now())
    on conflict (publisher_id) do update set dados = excluded.dados, atualizado_em = now();
  return jsonb_build_object('ok', true, 'posts', jsonb_array_length(coalesce(p_posts, '[]'::jsonb)), 'totalPosts', (select count(*) from jsonb_object_keys(r->'posts')));
end; $$;
revoke all on function public.social_importar(text, text, text, text, jsonb, jsonb) from public;
grant execute on function public.social_importar(text, text, text, text, jsonb, jsonb) to anon, authenticated;

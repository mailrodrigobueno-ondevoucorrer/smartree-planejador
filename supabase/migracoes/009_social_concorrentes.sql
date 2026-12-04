-- SmarTree · Social Listening: concorrentes no Instagram
-- O script consulta, pela mesma API (Business Discovery), os perfis profissionais dos concorrentes cadastrados
-- e envia perfil e publicações recentes de cada um.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Requer a migração 007.

create or replace function public.social_concorrente(p_publisher text, p_token text, p_handle text, p_dia text, p_perfil jsonb, p_posts jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; c jsonb; k text; v_posts jsonb;
begin
  if p_token is null or length(p_token) < 20 or not exists (select 1 from public.integracoes where publisher_id = p_publisher and token = p_token) then
    raise exception 'Código de integração inválido para %', p_publisher;
  end if;
  if p_dia !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Data inválida: %', p_dia; end if;
  k := lower(regexp_replace(coalesce(p_handle, ''), '^@+', ''));
  if k = '' then raise exception 'Perfil do concorrente vazio'; end if;
  select dados into v from public.social_bases where publisher_id = p_publisher;
  v := coalesce(v, '{}'::jsonb);
  if v->'concorrentes' is null then v := v || '{"concorrentes":{}}'::jsonb; end if;
  c := coalesce(v#>array['concorrentes', k], '{}'::jsonb);
  select coalesce(jsonb_object_agg(e->>'id', e), '{}'::jsonb) into v_posts
    from jsonb_array_elements(coalesce(p_posts, '[]'::jsonb)) e where coalesce(e->>'id', '') <> '';
  c := c || jsonb_build_object(
    'perfil', coalesce(p_perfil, '{}'::jsonb),
    'fotos', coalesce(c->'fotos', '{}'::jsonb) || jsonb_build_object(p_dia, jsonb_build_object('seg', p_perfil->'seguidores', 'pubs', p_perfil->'publicacoes')),
    'posts', coalesce(c->'posts', '{}'::jsonb) || v_posts,
    'coletadoEm', now());
  v := jsonb_set(v, array['concorrentes', k], c, true);
  insert into public.social_bases (publisher_id, dados, atualizado_em) values (p_publisher, v, now())
    on conflict (publisher_id) do update set dados = excluded.dados, atualizado_em = now();
  return jsonb_build_object('ok', true, 'perfil', k, 'posts', jsonb_array_length(coalesce(p_posts, '[]'::jsonb)));
end; $$;
revoke all on function public.social_concorrente(text, text, text, text, jsonb, jsonb) from public;
grant execute on function public.social_concorrente(text, text, text, text, jsonb, jsonb) to anon, authenticated;

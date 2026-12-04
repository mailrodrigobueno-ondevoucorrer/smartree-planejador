-- SmarTree · Social Listening: hashtags do Instagram (busca por hashtag da API da Meta)
-- Cada coleta envia, por hashtag, as publicações recentes e as mais populares encontradas no dia.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Requer a migração 007.

create or replace function public.social_hashtags(p_publisher text, p_token text, p_dia text, p_tags jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; h jsonb; t text; novo jsonb; atual jsonb; n int := 0;
begin
  if p_token is null or length(p_token) < 20 or not exists (select 1 from public.integracoes where publisher_id = p_publisher and token = p_token) then
    raise exception 'Código de integração inválido para %', p_publisher;
  end if;
  if p_dia !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Data inválida: %', p_dia; end if;
  select dados into v from public.social_bases where publisher_id = p_publisher;
  v := coalesce(v, '{}'::jsonb);
  h := coalesce(v->'hashtags', '{}'::jsonb);
  -- p_tags: {"#tag": {"recentes": n, "engRecentes": soma, "posts": [{id, dia, legenda, curt, coment, link}]}}
  for t, novo in select * from jsonb_each(coalesce(p_tags, '{}'::jsonb)) loop
    atual := coalesce(h->t, '{}'::jsonb);
    atual := atual || jsonb_build_object(
      'dias', coalesce(atual->'dias', '{}'::jsonb) || jsonb_build_object(p_dia, jsonb_build_object('recentes', novo->'recentes', 'engRecentes', novo->'engRecentes')),
      'posts', coalesce(atual->'posts', '{}'::jsonb) || coalesce((select jsonb_object_agg(e->>'id', e) from jsonb_array_elements(coalesce(novo->'posts', '[]'::jsonb)) e where coalesce(e->>'id','') <> ''), '{}'::jsonb),
      'coletadoEm', now());
    h := h || jsonb_build_object(t, atual);
    n := n + 1;
  end loop;
  v := v || jsonb_build_object('hashtags', h);
  insert into public.social_bases (publisher_id, dados, atualizado_em) values (p_publisher, v, now())
    on conflict (publisher_id) do update set dados = excluded.dados, atualizado_em = now();
  return jsonb_build_object('ok', true, 'hashtags', n);
end; $$;
revoke all on function public.social_hashtags(text, text, text, jsonb) from public;
grant execute on function public.social_hashtags(text, text, text, jsonb) to anon, authenticated;

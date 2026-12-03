-- SmarTree · Análise de receita: quebra por dispositivo (Desktop, Mobile, Tablet)
-- As linhas da base ganham o dispositivo na 9ª posição. Um dia de um bloco que chega na importação
-- substitui por completo o que havia dele (com ou sem dispositivo), para não somar em dobro.
-- Rode uma vez no Supabase: SQL Editor › New query › Run.

create or replace function public.analise_importar(p_publisher text, p_token text, p_linhas jsonb, p_origem text default 'Planilha Google')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_base jsonb; v_linhas jsonb; v_arq jsonb; v_n int;
begin
  if p_token is null or length(p_token) < 20 or not exists (select 1 from public.integracoes where publisher_id = p_publisher and token = p_token) then
    raise exception 'Código de integração inválido para %', p_publisher;
  end if;
  if jsonb_typeof(p_linhas) <> 'array' then raise exception 'p_linhas precisa ser uma lista'; end if;
  v_n := jsonb_array_length(p_linhas);
  select dados into v_base from public.analise_bases where publisher_id = p_publisher;
  with novas as (
    select l from jsonb_array_elements(p_linhas) l
    where jsonb_typeof(l) = 'array' and (l->>0) ~ '^\d{4}-\d{2}-\d{2}$' and coalesce(l->>1, '') <> ''
  ), antigas as (
    select case when jsonb_typeof(l->1) = 'number' then jsonb_set(l, '{1}', coalesce(v_base->'blocos'->((l->>1)::int), to_jsonb((l->>1)))) else l end as l
    from jsonb_array_elements(coalesce(v_base->'linhas', '[]'::jsonb)) l
  ), antigas_restantes as (
    select a.l from antigas a where not exists (select 1 from novas n where n.l->>0 = a.l->>0 and n.l->>1 = a.l->>1)
  ), todas as (
    select distinct on (l->>0, l->>1, coalesce(l->>8, '')) l from (select l, 1 as ord from novas union all select l, 2 from antigas_restantes) x
    order by l->>0, l->>1, coalesce(l->>8, ''), ord
  )
  select coalesce(jsonb_agg(l order by l->>0, l->>1, coalesce(l->>8, '')), '[]'::jsonb) into v_linhas from todas;
  v_arq := coalesce(v_base->'arquivos', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('nome', p_origem, 'em', now(), 'registros', v_n, 'auto', true));
  if jsonb_array_length(v_arq) > 20 then
    select jsonb_agg(e order by i) into v_arq from jsonb_array_elements(v_arq) with ordinality t(e, i) where i > jsonb_array_length(v_arq) - 20;
  end if;
  insert into public.analise_bases (publisher_id, dados, atualizado_em)
    values (p_publisher, jsonb_build_object('v', 2, 'linhas', v_linhas, 'arquivos', v_arq), now())
    on conflict (publisher_id) do update set dados = excluded.dados, atualizado_em = now();
  update public.integracoes set config = config || jsonb_build_object('ultimaAtualizacao', now(), 'ultimosRegistros', v_n) where publisher_id = p_publisher;
  return jsonb_build_object('ok', true, 'recebidos', v_n, 'total', jsonb_array_length(v_linhas));
end; $$;
revoke all on function public.analise_importar(text, text, jsonb, text) from public;
grant execute on function public.analise_importar(text, text, jsonb, text) to anon, authenticated;

-- SmarTree · Análise de receita: atualização automática pela planilha do Google
-- O script do Google (Apps Script) lê o relatório que o GAM envia por e-mail, grava na planilha
-- e envia as linhas para a base com um código de integração do publisher.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Pode ser executado de novo sem perder dados.

create table if not exists public.integracoes (
  publisher_id  text primary key references public.publishers(id) on delete cascade,
  token         text not null,
  config        jsonb not null default '{}'::jsonb,   -- nome do relatório no GAM, frequência, horário, planilha
  atualizado_em timestamptz not null default now()
);
alter table public.integracoes enable row level security;
drop policy if exists integracoes_admin on public.integracoes;
create policy integracoes_admin on public.integracoes for all using (public.eh_admin()) with check (public.eh_admin());
grant select, insert, update, delete on public.integracoes to authenticated;

-- recebe linhas [dia, bloco, impressões, receita, solicitações, visíveis, mensuráveis, cliques]
-- e junta com a base: dias e blocos repetidos são substituídos pelos novos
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
  with antigas as (
    select case when jsonb_typeof(l->1) = 'number' then jsonb_set(l, '{1}', coalesce(v_base->'blocos'->((l->>1)::int), to_jsonb((l->>1)))) else l end as l
    from jsonb_array_elements(coalesce(v_base->'linhas', '[]'::jsonb)) l
  ), novas as (
    select l from jsonb_array_elements(p_linhas) l
    where jsonb_typeof(l) = 'array' and (l->>0) ~ '^\d{4}-\d{2}-\d{2}$' and coalesce(l->>1, '') <> ''
  ), todas as (
    select distinct on (l->>0, l->>1) l from (select l, 1 as ord from novas union all select l, 2 from antigas) x
    order by l->>0, l->>1, ord
  )
  select coalesce(jsonb_agg(l order by l->>0, l->>1), '[]'::jsonb) into v_linhas from todas;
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

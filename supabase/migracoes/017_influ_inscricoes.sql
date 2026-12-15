-- SmarTree · Influenciadores: página pública de inscrição e aprovação em um clique.
-- A página <cliente>.smartree.com.br/inscricao lê o programa (influ_programa_publico) e envia a inscrição
-- (influ_inscrever). Só quem tem o módulo liberado vê e aprova as inscrições.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Requer a migração 016.

-- configuração do programa de embaixadores de cada cliente
create table if not exists public.influ_programa (
  publisher_id   text primary key references public.publishers(id) on delete cascade,
  nome           text not null default 'Programa de embaixadores',
  texto          text,                          -- apresentação na página
  regulamento    text,                          -- termos que o candidato aceita
  aberto         boolean not null default false,
  cupom_sufixo   text not null default '10',    -- cupom sugerido = primeiro nome + sufixo (MARINA10)
  desconto       text,
  comissao_pct   numeric(5,2) not null default 0 check (comissao_pct between 0 and 100),
  atualizado_em  timestamptz not null default now()
);

-- inscrições recebidas pela página pública
create table if not exists public.influ_inscricoes (
  id               uuid primary key default gen_random_uuid(),
  publisher_id     text not null references public.publishers(id) on delete cascade,
  nome             text not null,
  instagram        text not null,
  email            text not null,
  telefone         text,
  cidade           text,
  uf               text,
  motivo           text,
  aceite_em        timestamptz not null,
  status           text not null default 'nova' check (status in ('nova','aprovada','recusada')),
  influenciador_id uuid references public.influ_influenciadores(id) on delete set null,
  criado_em        timestamptz not null default now(),
  decidido_em      timestamptz,
  unique (publisher_id, instagram)
);
create index if not exists influ_inscricoes_status on public.influ_inscricoes (publisher_id, status, criado_em desc);

do $$ declare t text; begin
  foreach t in array array['influ_programa','influ_inscricoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_ler', t);
    execute format('drop policy if exists %I on public.%I', t || '_gravar', t);
    execute format('create policy %I on public.%I for select using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode(''influenciadores'')))', t || '_ler', t);
    execute format('create policy %I on public.%I for all using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode(''influenciadores''))) with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode(''influenciadores'')))', t || '_gravar', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- leitura pública do programa: só nome e marca do cliente e os textos do programa (nada de dados internos)
create or replace function public.influ_programa_publico(p_id text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'nome', p.dados->>'nome', 'marca', coalesce(p.dados->'marca', '{}'::jsonb),
    'programa', case when g.publisher_id is null then null else jsonb_build_object('nome', g.nome, 'texto', g.texto, 'regulamento', g.regulamento, 'aberto', g.aberto) end)
  from public.publishers p left join public.influ_programa g on g.publisher_id = p.id
  where p.id = p_id and coalesce(p.dados->'modulos', '[]'::jsonb) ? 'influenciadores';
$$;
grant execute on function public.influ_programa_publico(text) to anon, authenticated;

-- envio público da inscrição, com validação e limite simples contra abuso
create or replace function public.influ_inscrever(p_publisher text, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_nome text := left(trim(coalesce(p_dados->>'nome', '')), 120);
  v_ig   text := lower(regexp_replace(trim(coalesce(p_dados->>'instagram', '')), '^@+', ''));
  v_mail text := lower(left(trim(coalesce(p_dados->>'email', '')), 120));
  v_tel  text := left(regexp_replace(coalesce(p_dados->>'telefone', ''), '[^0-9()+ -]', '', 'g'), 20);
  v_uf   text := upper(left(trim(coalesce(p_dados->>'uf', '')), 2));
begin
  if not exists (select 1 from public.influ_programa g join public.publishers p on p.id = g.publisher_id
                 where g.publisher_id = p_publisher and g.aberto and coalesce(p.dados->'modulos', '[]'::jsonb) ? 'influenciadores') then
    raise exception 'As inscrições deste programa estão fechadas.';
  end if;
  v_ig := regexp_replace(v_ig, '^https?://(www\.)?instagram\.com/', '');
  v_ig := regexp_replace(v_ig, '[/?#].*$', '');
  if length(v_nome) < 2 then raise exception 'Informe seu nome.'; end if;
  if v_ig !~ '^[a-z0-9._]{1,30}$' then raise exception 'Confira o seu @ do Instagram.'; end if;
  if v_mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Confira o seu e-mail.'; end if;
  if coalesce((p_dados->>'aceite')::boolean, false) is not true then raise exception 'É preciso aceitar o regulamento.'; end if;
  if (select count(*) from public.influ_inscricoes where publisher_id = p_publisher and criado_em > now() - interval '1 hour') >= 60 then
    raise exception 'Muitas inscrições ao mesmo tempo. Tente de novo em alguns minutos.';
  end if;
  if exists (select 1 from public.influ_inscricoes where publisher_id = p_publisher and instagram = v_ig)
     or exists (select 1 from public.influ_influenciadores where publisher_id = p_publisher and instagram = v_ig) then
    return jsonb_build_object('ok', true, 'repetida', true);
  end if;
  insert into public.influ_inscricoes (publisher_id, nome, instagram, email, telefone, cidade, uf, motivo, aceite_em)
  values (p_publisher, v_nome, v_ig, v_mail, nullif(v_tel, ''), nullif(left(trim(coalesce(p_dados->>'cidade', '')), 80), ''),
          nullif(v_uf, ''), nullif(left(trim(coalesce(p_dados->>'motivo', '')), 600), ''), now());
  return jsonb_build_object('ok', true);
end; $$;
revoke all on function public.influ_inscrever(text, jsonb) from public;
grant execute on function public.influ_inscrever(text, jsonb) to anon, authenticated;

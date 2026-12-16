-- SmarTree · Influenciadores: Portal do Influenciador e Financeiro.
-- A marca libera o portal no cadastro do influenciador; ele cria a senha em <cliente>.smartree.com.br/parceiro
-- com o mesmo e-mail do cadastro e, depois de confirmar o e-mail, vê só os próprios dados:
-- ganhos, Instagram, campanhas e financeiro (dados de recebimento, notas fiscais e pagamentos).
-- A marca fecha o mês no módulo (seção Financeiro), recebe a nota fiscal e marca como pago.
-- Rode uma vez no Supabase: SQL Editor › New query › Run. Requer as migrações 016 a 018.

-- acesso ao portal e dados de recebimento
alter table public.influ_influenciadores add column if not exists portal boolean not null default false;
alter table public.influ_influenciadores add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.influ_influenciadores add column if not exists portal_entrou_em timestamptz;
alter table public.influ_influenciadores add column if not exists receb jsonb not null default '{}'::jsonb;  -- {tipo:'PF'|'PJ', nome, documento, pix_tipo, pix_chave}
create index if not exists influ_inf_user on public.influ_influenciadores (user_id);

-- pagamentos de comissão por mês (a marca fecha o mês; o valor fica congelado)
create table if not exists public.influ_pagamentos (
  id               uuid primary key default gen_random_uuid(),
  publisher_id     text not null references public.publishers(id) on delete cascade,
  influenciador_id uuid not null references public.influ_influenciadores(id) on delete cascade,
  competencia      date not null,                 -- primeiro dia do mês
  pedidos          int not null default 0,
  receita_centavos bigint not null default 0,
  comissao_pct     numeric(5,2) not null default 0,
  valor_centavos   bigint not null default 0,
  status           text not null default 'a_pagar' check (status in ('a_pagar','nf_enviada','pago','cancelado')),
  nf_arquivo       text,
  nf_numero        text,
  nf_enviada_em    timestamptz,
  pago_em          date,
  obs              text,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  unique (publisher_id, influenciador_id, competencia)
);
alter table public.influ_pagamentos enable row level security;
drop policy if exists influ_pagamentos_ler on public.influ_pagamentos;
drop policy if exists influ_pagamentos_gravar on public.influ_pagamentos;
create policy influ_pagamentos_ler on public.influ_pagamentos for select using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('influenciadores')));
create policy influ_pagamentos_gravar on public.influ_pagamentos for all
  using (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('influenciadores')))
  with check (public.eh_admin() or (publisher_id = public.meu_publisher() and public.pode('influenciadores')));
grant select, insert, update, delete on public.influ_pagamentos to authenticated;

-- quem é o influenciador logado nesta marca (só com portal liberado e e-mail confirmado)
create or replace function public.influ_eu(p_publisher text) returns uuid
language sql stable security definer set search_path = public, auth as $$
  select i.id from public.influ_influenciadores i
   where i.publisher_id = p_publisher and i.portal and auth.uid() is not null
     and (i.user_id = auth.uid()
          or (i.user_id is null and lower(i.email) = lower(auth.jwt()->>'email')
              and exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null)))
   order by (i.user_id = auth.uid()) desc nulls last limit 1;
$$;
grant execute on function public.influ_eu(text) to authenticated;

-- ao entrar: liga a conta aos cadastros com o mesmo e-mail e devolve as marcas disponíveis
create or replace function public.influ_portal_entrar() returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare v_mail text := lower(coalesce(auth.jwt()->>'email', '')); v_ok boolean;
begin
  if auth.uid() is null then raise exception 'Entre com o seu e-mail e senha.'; end if;
  select u.email_confirmed_at is not null into v_ok from auth.users u where u.id = auth.uid();
  if not coalesce(v_ok, false) then return jsonb_build_object('confirmar', true, 'marcas', '[]'::jsonb); end if;
  update public.influ_influenciadores set user_id = auth.uid(), portal_entrou_em = coalesce(portal_entrou_em, now())
   where portal and user_id is null and lower(email) = v_mail;
  return jsonb_build_object('marcas', coalesce((
    select jsonb_agg(jsonb_build_object('publisher', p.id, 'nome', p.dados->>'nome', 'marca', coalesce(p.dados->'marca', '{}'::jsonb), 'influenciador', i.nome) order by p.dados->>'nome')
      from public.influ_influenciadores i join public.publishers p on p.id = i.publisher_id
     where i.portal and i.user_id = auth.uid() and coalesce(p.dados->'modulos', '[]'::jsonb) ? 'influenciadores'), '[]'::jsonb));
end; $$;
grant execute on function public.influ_portal_entrar() to authenticated;

-- tudo o que o influenciador vê no portal, só dele
create or replace function public.influ_portal_dados(p_publisher text) returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare v_id uuid := public.influ_eu(p_publisher); i public.influ_influenciadores;
begin
  if v_id is null then raise exception 'Seu acesso a esta marca não está liberado.'; end if;
  select * into i from public.influ_influenciadores where id = v_id;
  return jsonb_build_object(
    'marca', (select jsonb_build_object('nome', dados->>'nome', 'marca', coalesce(dados->'marca', '{}'::jsonb)) from public.publishers where id = p_publisher),
    'programa', (select nome from public.influ_programa where publisher_id = p_publisher),
    'eu', jsonb_build_object('id', i.id, 'nome', i.nome, 'instagram', i.instagram, 'email', i.email, 'telefone', i.telefone, 'cupom', i.cupom, 'desconto', i.desconto,
                             'comissao_pct', i.comissao_pct, 'status', i.status, 'receb', i.receb, 'desde', i.criado_em),
    'perfil', (select jsonb_build_object('dados', dados, 'erro', erro, 'coletado_em', coletado_em) from public.influ_perfis where publisher_id = p_publisher and instagram = i.instagram),
    'posts', coalesce((select jsonb_agg(x order by x.dia desc) from (
        select post_id as id, dia, hora, tipo, left(legenda, 2200) as legenda, curt, coment, views, link, thumb from public.influ_posts
         where publisher_id = p_publisher and instagram = i.instagram order by dia desc limit 300) x), '[]'::jsonb),
    'campanhas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'inicio', c.inicio, 'fim', c.fim, 'hashtags', c.hashtags, 'mencao', c.mencao,
        'exige_cupom', c.exige_cupom, 'posts_minimos', c.posts_minimos, 'briefing', c.briefing) order by c.inicio desc)
        from public.influ_campanhas c where c.publisher_id = p_publisher and v_id = any(c.participantes)), '[]'::jsonb),
    'vendas', coalesce((select jsonb_agg(jsonb_build_object('dia', v.dia, 'pedidos', v.n, 'receita', v.r) order by v.dia) from (
        select dia, count(*) n, sum(valor_centavos) r from public.influ_vendas
         where publisher_id = p_publisher and upper(cupom) = upper(i.cupom) and dia >= current_date - 400 group by dia) v), '[]'::jsonb),
    'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'competencia', g.competencia, 'pedidos', g.pedidos, 'receita', g.receita_centavos, 'comissao_pct', g.comissao_pct,
        'valor', g.valor_centavos, 'status', g.status, 'nf_numero', g.nf_numero, 'nf_enviada_em', g.nf_enviada_em, 'pago_em', g.pago_em, 'obs', g.obs) order by g.competencia desc)
        from public.influ_pagamentos g where g.influenciador_id = v_id and g.status <> 'cancelado'), '[]'::jsonb));
end; $$;
grant execute on function public.influ_portal_dados(text) to authenticated;

-- o influenciador atualiza os próprios dados de recebimento
create or replace function public.influ_portal_receb(p_publisher text, p_dados jsonb) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare v_id uuid := public.influ_eu(p_publisher); v jsonb;
begin
  if v_id is null then raise exception 'Seu acesso a esta marca não está liberado.'; end if;
  v := jsonb_build_object(
    'tipo', case when p_dados->>'tipo' = 'PJ' then 'PJ' else 'PF' end,
    'nome', left(trim(coalesce(p_dados->>'nome', '')), 140),
    'documento', left(regexp_replace(coalesce(p_dados->>'documento', ''), '[^0-9]', '', 'g'), 14),
    'pix_tipo', case when p_dados->>'pix_tipo' in ('cpf','cnpj','email','telefone','aleatoria') then p_dados->>'pix_tipo' else 'cpf' end,
    'pix_chave', left(trim(coalesce(p_dados->>'pix_chave', '')), 120),
    'atualizado_em', now());
  if length(v->>'documento') not in (11, 14) then raise exception 'Confira o CPF ou CNPJ.'; end if;
  if length(v->>'pix_chave') < 3 then raise exception 'Informe a chave PIX.'; end if;
  update public.influ_influenciadores set receb = v where id = v_id;
  return jsonb_build_object('ok', true);
end; $$;
grant execute on function public.influ_portal_receb(text, jsonb) to authenticated;

-- o influenciador registra a nota fiscal de um pagamento (o arquivo vai antes para o bucket influ-nf)
create or replace function public.influ_portal_nf(p_publisher text, p_pagamento uuid, p_arquivo text, p_numero text) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare v_id uuid := public.influ_eu(p_publisher);
begin
  if v_id is null then raise exception 'Seu acesso a esta marca não está liberado.'; end if;
  if p_arquivo is null or p_arquivo not like p_publisher || '/' || v_id::text || '/%' then raise exception 'Arquivo inválido.'; end if;
  update public.influ_pagamentos set nf_arquivo = p_arquivo, nf_numero = left(trim(coalesce(p_numero, '')), 40), nf_enviada_em = now(), status = 'nf_enviada', atualizado_em = now()
   where id = p_pagamento and influenciador_id = v_id and status in ('a_pagar','nf_enviada');
  if not found then raise exception 'Este pagamento não aceita nota fiscal agora.'; end if;
  return jsonb_build_object('ok', true);
end; $$;
grant execute on function public.influ_portal_nf(text, uuid, text, text) to authenticated;

-- notas fiscais: pasta <publisher>/<influenciador>/; o influenciador envia a dele, a marca lê
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('influ-nf', 'influ-nf', false, 10485760, array['application/pdf','application/xml','text/xml','image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = array['application/pdf','application/xml','text/xml','image/jpeg','image/png'];
drop policy if exists influ_nf_enviar on storage.objects;
drop policy if exists influ_nf_ler on storage.objects;
create policy influ_nf_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'influ-nf' and (storage.foldername(name))[2] = public.influ_eu((storage.foldername(name))[1])::text);
create policy influ_nf_ler on storage.objects for select to authenticated
  using (bucket_id = 'influ-nf' and (public.eh_admin()
         or ((storage.foldername(name))[1] = public.meu_publisher() and public.pode('influenciadores'))
         or (storage.foldername(name))[2] = public.influ_eu((storage.foldername(name))[1])::text));

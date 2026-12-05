-- =====================================================================
--  MENS WEAR — Sistema de vendas, clientes, ajustes e metas
--  Banco: Postgres (Supabase)
--
--  Segurança:
--   * As tabelas ficam no schema "app", que NÃO é exposto pela API.
--   * O app só conversa com o banco pelas funções do schema "public"
--     (RPC), e toda função exige um token de sessão válido.
--   * Senhas guardadas com bcrypt (pgcrypto). Tokens guardados como hash.
--
--  Este arquivo pode ser executado mais de uma vez (idempotente).
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
revoke all on schema app from public;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------

create table if not exists app.usuarios (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  usuario       text not null unique,
  senha_hash    text not null,
  papel         text not null default 'vendedor' check (papel in ('admin','vendedor')),
  vende         boolean not null default true,      -- aparece como vendedor nas vendas/metas
  ativo         boolean not null default true,
  trocar_senha  boolean not null default true,      -- obriga a trocar a senha no próximo login
  tentativas    int not null default 0,
  bloqueado_ate timestamptz,
  criado_em     timestamptz not null default now()
);

create table if not exists app.sessoes (
  token_hash  text primary key,
  usuario_id  uuid not null references app.usuarios(id) on delete cascade,
  criado_em   timestamptz not null default now(),
  expira_em   timestamptz not null
);
create index if not exists sessoes_usuario_idx on app.sessoes(usuario_id);

create table if not exists app.produtos (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null,
  categoria  text not null default 'Outros',
  ajustavel  boolean not null default false,   -- costuma precisar de ajuste (terno, calça...)
  ativo      boolean not null default true,
  ordem      int not null default 100,
  criado_em  timestamptz not null default now()
);
create unique index if not exists produtos_nome_uidx on app.produtos (lower(nome));

create table if not exists app.clientes (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  whatsapp      text,                               -- só dígitos, com 55 (ex.: 5511987654321)
  vendedor_id   uuid references app.usuarios(id) on delete set null,
  tam_camisa    text,
  tam_calca     text,
  tam_paleto    text,
  observacoes   text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists clientes_whatsapp_uidx on app.clientes (whatsapp) where whatsapp is not null;
create index if not exists clientes_vendedor_idx on app.clientes (vendedor_id);

create table if not exists app.vendas (
  id                  uuid primary key default gen_random_uuid(),
  numero              bigint generated always as identity unique,
  data                date not null,
  vendedor_id         uuid not null references app.usuarios(id),
  cliente_id          uuid references app.clientes(id) on delete set null,
  cliente_nome        text,
  subtotal            numeric(12,2) not null default 0,
  desconto            numeric(12,2) not null default 0,
  total               numeric(12,2) not null check (total >= 0),
  forma_pagamento     text not null,
  parcelas            int,
  observacoes         text,
  cancelada           boolean not null default false,
  cancelada_em        timestamptz,
  motivo_cancelamento text,
  criado_por          uuid references app.usuarios(id) on delete set null,
  criado_em           timestamptz not null default now()
);
create index if not exists vendas_data_idx on app.vendas (data);
create index if not exists vendas_vendedor_data_idx on app.vendas (vendedor_id, data);
create index if not exists vendas_cliente_idx on app.vendas (cliente_id);

create table if not exists app.venda_itens (
  id           uuid primary key default gen_random_uuid(),
  venda_id     uuid not null references app.vendas(id) on delete cascade,
  produto_id   uuid references app.produtos(id) on delete set null,
  produto_nome text not null,
  tamanho      text,
  quantidade   int not null check (quantidade > 0),
  valor_unit   numeric(12,2) not null check (valor_unit >= 0),
  ordem        int not null default 0
);
create index if not exists venda_itens_venda_idx on app.venda_itens (venda_id);

create table if not exists app.ajustes (
  id            uuid primary key default gen_random_uuid(),
  numero        bigint generated always as identity unique,
  venda_id      uuid references app.vendas(id) on delete set null,
  cliente_id    uuid not null references app.clientes(id) on delete cascade,
  vendedor_id   uuid references app.usuarios(id) on delete set null,
  peca          text not null default 'Terno',
  servicos      text[] not null default '{}',
  descricao     text,
  data_cliente  date not null,                 -- dia que o cliente precisa da peça
  data_alfaiate date not null,                 -- dia que o alfaiate devolve / pegar no alfaiate
  status        text not null default 'aguardando'
                check (status in ('aguardando','alfaiate','pronto','entregue','cancelado')),
  enviado_em    timestamptz,
  pronto_em     timestamptz,
  avisado_em    timestamptz,
  entregue_em   timestamptz,
  criado_por    uuid references app.usuarios(id) on delete set null,
  criado_em     timestamptz not null default now()
);
create index if not exists ajustes_status_idx on app.ajustes (status);
create index if not exists ajustes_cliente_idx on app.ajustes (cliente_id);

create table if not exists app.metas (
  id          uuid primary key default gen_random_uuid(),
  ano         int not null check (ano between 2000 and 2100),
  mes         int not null check (mes between 1 and 12),
  vendedor_id uuid references app.usuarios(id) on delete cascade,   -- null = meta da loja
  valor       numeric(12,2) not null check (valor > 0)
);
create unique index if not exists metas_uidx
  on app.metas (ano, mes, coalesce(vendedor_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Defesa extra: RLS ligado e sem políticas = nenhum acesso direto às tabelas.
alter table app.usuarios    enable row level security;
alter table app.sessoes     enable row level security;
alter table app.produtos    enable row level security;
alter table app.clientes    enable row level security;
alter table app.vendas      enable row level security;
alter table app.venda_itens enable row level security;
alter table app.ajustes     enable row level security;
alter table app.metas       enable row level security;

-- ---------------------------------------------------------------------
-- Funções internas (schema app — não expostas)
-- ---------------------------------------------------------------------

create or replace function app.hoje() returns date
language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

create or replace function app.digitos(t text) returns text
language sql immutable as $$
  select nullif(regexp_replace(coalesce(t, ''), '\D', '', 'g'), '')
$$;

-- Normaliza WhatsApp brasileiro para 55 + DDD + número.
create or replace function app.fone(t text) returns text
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(t, ''), '\D', '', 'g');
begin
  if d = '' then return null; end if;
  d := regexp_replace(d, '^0+', '');
  if length(d) in (10, 11) then d := '55' || d; end if;
  if length(d) < 12 or length(d) > 13 then
    raise exception 'WhatsApp inválido. Informe DDD + número (ex.: 11 98765-4321)';
  end if;
  return d;
end $$;

create or replace function app.hash_token(p_token text) returns text
language sql immutable as $$
  select encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
$$;

create or replace function app.usuario_da_sessao(p_token text) returns app.usuarios
language plpgsql as $$
declare s app.sessoes; u app.usuarios;
begin
  select * into s from app.sessoes where token_hash = app.hash_token(p_token);
  if not found or s.expira_em < now() then
    raise exception 'SESSAO_EXPIRADA';
  end if;
  select * into u from app.usuarios where id = s.usuario_id;
  if not found or not u.ativo then
    raise exception 'SESSAO_EXPIRADA';
  end if;
  if s.expira_em < now() + interval '20 days' then
    update app.sessoes set expira_em = now() + interval '30 days' where token_hash = s.token_hash;
  end if;
  return u;
end $$;

create or replace function app.exigir_admin(p_token text) returns app.usuarios
language plpgsql as $$
declare u app.usuarios;
begin
  u := app.usuario_da_sessao(p_token);
  if u.papel <> 'admin' then
    raise exception 'Acesso restrito ao administrador';
  end if;
  return u;
end $$;

create or replace function app.usuario_json(u app.usuarios) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', u.id, 'nome', u.nome, 'usuario', u.usuario, 'papel', u.papel,
    'vende', u.vende, 'ativo', u.ativo, 'trocar_senha', u.trocar_senha)
$$;

create or replace function app.cliente_json(c app.clientes) returns jsonb
language sql stable as $$
  select case when c.id is null then null else jsonb_build_object(
    'id', c.id, 'nome', c.nome, 'whatsapp', c.whatsapp, 'vendedor_id', c.vendedor_id,
    'tam_camisa', c.tam_camisa, 'tam_calca', c.tam_calca, 'tam_paleto', c.tam_paleto,
    'observacoes', c.observacoes, 'criado_em', c.criado_em) end
$$;

-- O usuário pode ver este cliente? (admin vê todos; vendedor vê os seus)
create or replace function app.pode_ver_cliente(u app.usuarios, p_cliente uuid) returns boolean
language sql stable as $$
  select u.papel = 'admin'
      or exists (select 1 from app.clientes c where c.id = p_cliente and c.vendedor_id = u.id)
      or exists (select 1 from app.vendas v where v.cliente_id = p_cliente and v.vendedor_id = u.id)
$$;

-- Cria cliente a partir de {nome, whatsapp, ...}; se o WhatsApp já existe, devolve o existente.
create or replace function app.obter_ou_criar_cliente(c jsonb, p_vendedor uuid) returns app.clientes
language plpgsql as $$
declare r app.clientes; v_nome text; v_fone text;
begin
  v_nome := nullif(trim(c->>'nome'), '');
  if v_nome is null then raise exception 'Informe o nome do cliente'; end if;
  v_fone := app.fone(c->>'whatsapp');
  if v_fone is null then raise exception 'Informe o WhatsApp do cliente'; end if;
  select * into r from app.clientes where whatsapp = v_fone;
  if found then return r; end if;
  insert into app.clientes (nome, whatsapp, vendedor_id, tam_camisa, tam_calca, tam_paleto, observacoes)
  values (v_nome, v_fone, p_vendedor,
          nullif(trim(c->>'tam_camisa'), ''), nullif(trim(c->>'tam_calca'), ''),
          nullif(trim(c->>'tam_paleto'), ''), nullif(trim(c->>'observacoes'), ''))
  returning * into r;
  return r;
end $$;

create or replace function app.validar_ajuste(a jsonb, out servicos text[], out descricao text,
  out peca text, out d_cli date, out d_alf date)
language plpgsql as $$
begin
  servicos := coalesce(array(select distinct x from jsonb_array_elements_text(
                 case when jsonb_typeof(a->'servicos') = 'array' then a->'servicos' else '[]'::jsonb end) x
                 where trim(x) <> ''), '{}');
  descricao := nullif(trim(a->>'descricao'), '');
  peca := coalesce(nullif(trim(a->>'peca'), ''), 'Terno');
  if cardinality(servicos) = 0 and descricao is null then
    raise exception 'Informe qual ajuste será feito';
  end if;
  d_cli := nullif(a->>'data_cliente', '')::date;
  if d_cli is null then raise exception 'Informe para quando o cliente precisa da peça'; end if;
  d_alf := coalesce(nullif(a->>'data_alfaiate', '')::date, d_cli - 1);
  if d_alf > d_cli then
    raise exception 'A data de retirada no alfaiate precisa ser antes (ou no mesmo dia) da entrega ao cliente';
  end if;
end $$;

create or replace function app.ajustes_json(p_where_admin boolean, p_usuario uuid, p_status text[], p_cliente uuid, p_limite int)
returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(x order by x.ordem_status, x.data_alfaiate, x.numero), '[]'::jsonb) from (
    select a.id, a.numero, a.venda_id, vd.numero as venda_numero, vd.data as venda_data,
           a.cliente_id, c.nome as cliente_nome, c.whatsapp as cliente_whatsapp,
           a.vendedor_id, uv.nome as vendedor_nome,
           a.peca, a.servicos, a.descricao, a.data_cliente, a.data_alfaiate, a.status,
           a.enviado_em, a.pronto_em, a.avisado_em, a.entregue_em, a.criado_em,
           case a.status when 'pronto' then 1 when 'alfaiate' then 2 when 'aguardando' then 3
                         when 'entregue' then 4 else 5 end as ordem_status
    from app.ajustes a
    join app.clientes c on c.id = a.cliente_id
    left join app.usuarios uv on uv.id = a.vendedor_id
    left join app.vendas vd on vd.id = a.venda_id
    where (p_where_admin or a.vendedor_id = p_usuario)
      and (p_status is null or a.status = any (p_status))
      and (p_cliente is null or a.cliente_id = p_cliente)
    order by case when a.status in ('entregue','cancelado') then a.criado_em end desc nulls first
    limit p_limite
  ) x
$$;

-- ---------------------------------------------------------------------
-- API pública (RPC). Todas SECURITY DEFINER e com search_path fixo.
-- ---------------------------------------------------------------------

-- LOGIN ---------------------------------------------------------------
create or replace function public.login(p_usuario text, p_senha text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; tok text;
begin
  select * into u from app.usuarios where usuario = lower(trim(coalesce(p_usuario, '')));
  if not found or not u.ativo then
    perform pg_sleep(0.4);
    return jsonb_build_object('erro', 'Usuário ou senha inválidos');
  end if;
  if u.bloqueado_ate is not null and u.bloqueado_ate > now() then
    return jsonb_build_object('erro', 'Muitas tentativas erradas. Aguarde 5 minutos e tente de novo.');
  end if;
  if u.senha_hash <> extensions.crypt(coalesce(p_senha, ''), u.senha_hash) then
    if u.tentativas + 1 >= 6 then
      update app.usuarios set tentativas = 0, bloqueado_ate = now() + interval '5 minutes' where id = u.id;
    else
      update app.usuarios set tentativas = u.tentativas + 1 where id = u.id;
    end if;
    perform pg_sleep(0.4);
    return jsonb_build_object('erro', 'Usuário ou senha inválidos');
  end if;

  update app.usuarios set tentativas = 0, bloqueado_ate = null where id = u.id;
  delete from app.sessoes where expira_em < now();
  tok := encode(extensions.gen_random_bytes(32), 'hex');
  insert into app.sessoes (token_hash, usuario_id, expira_em)
  values (app.hash_token(tok), u.id, now() + interval '30 days');
  return jsonb_build_object('token', tok, 'usuario', app.usuario_json(u));
end $$;

create or replace function public.logout(p_token text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
begin
  delete from app.sessoes where token_hash = app.hash_token(p_token);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.trocar_senha(p_token text, p_atual text, p_nova text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios;
begin
  u := app.usuario_da_sessao(p_token);
  if u.senha_hash <> extensions.crypt(coalesce(p_atual, ''), u.senha_hash) then
    raise exception 'Senha atual incorreta';
  end if;
  if length(coalesce(p_nova, '')) < 6 then
    raise exception 'A nova senha precisa ter pelo menos 6 caracteres';
  end if;
  if p_nova = p_atual then
    raise exception 'A nova senha precisa ser diferente da atual';
  end if;
  update app.usuarios set senha_hash = extensions.crypt(p_nova, extensions.gen_salt('bf', 10)), trocar_senha = false
  where id = u.id returning * into u;
  delete from app.sessoes where usuario_id = u.id and token_hash <> app.hash_token(p_token);
  return app.usuario_json(u);
end $$;

-- DADOS BÁSICOS (vendedores e produtos) --------------------------------
create or replace function public.dados_base(p_token text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios;
begin
  u := app.usuario_da_sessao(p_token);
  return jsonb_build_object(
    'usuario', app.usuario_json(u),
    'hoje', app.hoje(),
    'vendedores', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'ativo', ativo) order by nome), '[]'::jsonb)
                   from app.usuarios where vende),
    'produtos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'categoria', categoria,
                   'ajustavel', ajustavel, 'ativo', ativo, 'ordem', ordem) order by ordem, nome), '[]'::jsonb)
                 from app.produtos)
  );
end $$;

-- VENDAS --------------------------------------------------------------
create or replace function public.registrar_venda(p_token text, p_venda jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare
  u app.usuarios; v_vend app.usuarios; v_cli app.clientes;
  v_cli_nome text; v_data date; v_item jsonb; v_sub numeric := 0; v_desc numeric; v_total numeric;
  v_id uuid; v_num bigint; v_aj jsonb; v_aj_id uuid; v_aj_num bigint; c jsonb;
  v_prod_id uuid; v_prod_nome text; v_qtd int; v_val numeric; v_ord int := 0; v_forma text; v_parc int;
  a record;
begin
  u := app.exigir_admin(p_token);

  select * into v_vend from app.usuarios
   where id = nullif(p_venda->>'vendedor_id', '')::uuid and vende and ativo;
  if not found then raise exception 'Selecione o vendedor da venda'; end if;

  v_data := coalesce(nullif(p_venda->>'data', '')::date, app.hoje());
  if v_data > app.hoje() then raise exception 'A data da venda não pode ser no futuro'; end if;

  if jsonb_typeof(p_venda->'itens') is distinct from 'array' or jsonb_array_length(p_venda->'itens') = 0 then
    raise exception 'Adicione pelo menos uma peça';
  end if;
  for v_item in select * from jsonb_array_elements(p_venda->'itens') loop
    v_qtd := coalesce(nullif(v_item->>'quantidade', '')::int, 1);
    v_val := nullif(v_item->>'valor_unit', '')::numeric;
    if v_qtd < 1 or v_qtd > 999 then raise exception 'Quantidade inválida'; end if;
    if v_val is null or v_val < 0 then raise exception 'Informe o valor de cada peça'; end if;
    v_sub := v_sub + v_qtd * round(v_val, 2);
  end loop;

  v_desc := round(coalesce(nullif(p_venda->>'desconto', '')::numeric, 0), 2);
  if v_desc < 0 or v_desc > v_sub then raise exception 'Desconto inválido'; end if;
  v_total := v_sub - v_desc;

  v_forma := nullif(trim(p_venda->>'forma_pagamento'), '');
  if v_forma is null then raise exception 'Selecione a forma de pagamento'; end if;
  v_parc := nullif(p_venda->>'parcelas', '')::int;
  if v_parc is not null and (v_parc < 1 or v_parc > 24) then raise exception 'Número de parcelas inválido'; end if;

  -- Cliente (opcional)
  c := p_venda->'cliente';
  if c is not null and jsonb_typeof(c) = 'object' then
    if nullif(c->>'id', '') is not null then
      select * into v_cli from app.clientes where id = (c->>'id')::uuid;
      if not found then raise exception 'Cliente não encontrado'; end if;
    elsif coalesce((c->>'cadastrar')::boolean, false) then
      v_cli := app.obter_ou_criar_cliente(c, v_vend.id);
    else
      v_cli_nome := nullif(trim(c->>'nome'), '');
    end if;
  end if;
  if v_cli.id is not null then v_cli_nome := v_cli.nome; end if;

  v_aj := p_venda->'ajuste';
  if v_aj is not null and jsonb_typeof(v_aj) <> 'object' then v_aj := null; end if;
  if v_aj is not null and v_cli.id is null then
    raise exception 'Para registrar ajuste, cadastre o cliente com WhatsApp';
  end if;

  insert into app.vendas (data, vendedor_id, cliente_id, cliente_nome, subtotal, desconto, total,
                          forma_pagamento, parcelas, observacoes, criado_por)
  values (v_data, v_vend.id, v_cli.id, v_cli_nome, v_sub, v_desc, v_total,
          v_forma, v_parc, nullif(trim(p_venda->>'observacoes'), ''), u.id)
  returning id, numero into v_id, v_num;

  for v_item in select * from jsonb_array_elements(p_venda->'itens') loop
    v_prod_id := null; v_prod_nome := null;
    if nullif(v_item->>'produto_id', '') is not null then
      select id, nome into v_prod_id, v_prod_nome from app.produtos where id = (v_item->>'produto_id')::uuid;
    end if;
    v_prod_nome := coalesce(v_prod_nome, nullif(trim(v_item->>'produto_nome'), ''));
    if v_prod_nome is null then raise exception 'Selecione o produto de cada peça'; end if;
    v_ord := v_ord + 1;
    insert into app.venda_itens (venda_id, produto_id, produto_nome, tamanho, quantidade, valor_unit, ordem)
    values (v_id, v_prod_id, v_prod_nome, nullif(trim(v_item->>'tamanho'), ''),
            coalesce(nullif(v_item->>'quantidade', '')::int, 1), round((v_item->>'valor_unit')::numeric, 2), v_ord);
  end loop;

  if v_aj is not null then
    select * into a from app.validar_ajuste(v_aj);
    insert into app.ajustes (venda_id, cliente_id, vendedor_id, peca, servicos, descricao,
                             data_cliente, data_alfaiate, status, enviado_em, criado_por)
    values (v_id, v_cli.id, v_vend.id, a.peca, a.servicos, a.descricao, a.d_cli, a.d_alf,
            case when coalesce((v_aj->>'enviado')::boolean, false) then 'alfaiate' else 'aguardando' end,
            case when coalesce((v_aj->>'enviado')::boolean, false) then now() end, u.id)
    returning id, numero into v_aj_id, v_aj_num;
  end if;

  return jsonb_build_object('id', v_id, 'numero', v_num, 'data', v_data, 'total', v_total,
    'vendedor_nome', v_vend.nome, 'ajuste_id', v_aj_id, 'ajuste_numero', v_aj_num,
    'cliente', app.cliente_json(v_cli));
end $$;

create or replace function public.cancelar_venda(p_token text, p_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios;
begin
  u := app.exigir_admin(p_token);
  update app.vendas set cancelada = true, cancelada_em = now(), motivo_cancelamento = nullif(trim(p_motivo), '')
   where id = p_id and not cancelada;
  if not found then raise exception 'Venda não encontrada ou já cancelada'; end if;
  update app.ajustes set status = 'cancelado'
   where venda_id = p_id and status in ('aguardando', 'alfaiate', 'pronto');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.listar_vendas(p_token text, p_filtros jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v_de date; v_ate date; v_vend uuid; v_busca text; v_fone text; v_cli uuid;
begin
  u := app.usuario_da_sessao(p_token);
  p_filtros := coalesce(p_filtros, '{}'::jsonb);
  v_de := coalesce(nullif(p_filtros->>'de', '')::date, date_trunc('month', app.hoje())::date);
  v_ate := coalesce(nullif(p_filtros->>'ate', '')::date, app.hoje());
  v_vend := case when u.papel = 'admin' then nullif(p_filtros->>'vendedor_id', '')::uuid else u.id end;
  v_cli := nullif(p_filtros->>'cliente_id', '')::uuid;
  v_busca := nullif(trim(p_filtros->>'busca'), '');
  v_fone := app.digitos(v_busca);
  if v_fone is not null and length(v_fone) < 4 then v_fone := null; end if;

  return (select coalesce(jsonb_agg(x order by x.data desc, x.numero desc), '[]'::jsonb) from (
    select v.id, v.numero, v.data, v.criado_em, v.subtotal, v.desconto, v.total, v.forma_pagamento, v.parcelas,
           v.observacoes, v.cancelada, v.motivo_cancelamento, v.vendedor_id, uv.nome as vendedor_nome,
           v.cliente_id, coalesce(c.nome, v.cliente_nome) as cliente_nome, c.whatsapp as cliente_whatsapp,
           (select coalesce(jsonb_agg(jsonb_build_object('produto_nome', i.produto_nome, 'tamanho', i.tamanho,
                     'quantidade', i.quantidade, 'valor_unit', i.valor_unit) order by i.ordem), '[]'::jsonb)
              from app.venda_itens i where i.venda_id = v.id) as itens,
           (select count(*) from app.ajustes a where a.venda_id = v.id and a.status <> 'cancelado') as ajustes
    from app.vendas v
    join app.usuarios uv on uv.id = v.vendedor_id
    left join app.clientes c on c.id = v.cliente_id
    where v.data between v_de and v_ate
      and (v_vend is null or v.vendedor_id = v_vend)
      and (v_cli is null or v.cliente_id = v_cli)
      and (v_busca is null
           or coalesce(c.nome, v.cliente_nome, '') ilike '%' || v_busca || '%'
           or v.numero::text = v_busca
           or (v_fone is not null and c.whatsapp like '%' || v_fone || '%')
           or exists (select 1 from app.venda_itens i where i.venda_id = v.id and i.produto_nome ilike '%' || v_busca || '%'))
    order by v.data desc, v.numero desc
    limit 1000
  ) x);
end $$;

-- CLIENTES ------------------------------------------------------------
create or replace function public.listar_clientes(p_token text, p_busca text, p_vendedor_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v_busca text := nullif(trim(p_busca), ''); v_fone text; v_vend uuid;
begin
  u := app.usuario_da_sessao(p_token);
  v_vend := case when u.papel = 'admin' then p_vendedor_id else u.id end;
  v_fone := app.digitos(v_busca);
  if v_fone is not null and length(v_fone) < 4 then v_fone := null; end if;

  return (select coalesce(jsonb_agg(x order by x.ultima_compra desc nulls last, x.nome), '[]'::jsonb) from (
    select c.id, c.nome, c.whatsapp, c.vendedor_id, uv.nome as vendedor_nome,
           c.tam_camisa, c.tam_calca, c.tam_paleto, c.observacoes, c.criado_em,
           s.qtd_compras, s.total_compras, s.ultima_compra,
           (select count(*) from app.ajustes a where a.cliente_id = c.id and a.status in ('aguardando','alfaiate','pronto')) as ajustes_abertos
    from app.clientes c
    left join app.usuarios uv on uv.id = c.vendedor_id
    left join lateral (
      select count(*) as qtd_compras, coalesce(sum(v.total), 0) as total_compras, max(v.data) as ultima_compra
      from app.vendas v where v.cliente_id = c.id and not v.cancelada
    ) s on true
    where (v_vend is null
           or c.vendedor_id = v_vend
           or exists (select 1 from app.vendas v where v.cliente_id = c.id and v.vendedor_id = v_vend))
      and (v_busca is null
           or c.nome ilike '%' || v_busca || '%'
           or (v_fone is not null and c.whatsapp like '%' || v_fone || '%'))
    limit 2000
  ) x);
end $$;

create or replace function public.cliente_detalhe(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; c app.clientes; v_vend_nome text;
begin
  u := app.usuario_da_sessao(p_token);
  select * into c from app.clientes where id = p_id;
  if not found then raise exception 'Cliente não encontrado'; end if;
  if not app.pode_ver_cliente(u, p_id) then raise exception 'Você não tem acesso a este cliente'; end if;
  select nome into v_vend_nome from app.usuarios where id = c.vendedor_id;
  return jsonb_build_object(
    'cliente', app.cliente_json(c) || jsonb_build_object('vendedor_nome', v_vend_nome),
    'vendas', public.listar_vendas(p_token, jsonb_build_object('de', '2000-01-01', 'ate', app.hoje(), 'cliente_id', p_id)),
    'ajustes', app.ajustes_json(u.papel = 'admin', u.id, null, p_id, 200)
  );
end $$;

create or replace function public.salvar_cliente(p_token text, p_cliente jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; r app.clientes; v_id uuid; v_nome text; v_fone text; v_outro text; v_vend uuid;
begin
  u := app.exigir_admin(p_token);
  v_id := nullif(p_cliente->>'id', '')::uuid;
  v_nome := nullif(trim(p_cliente->>'nome'), '');
  if v_nome is null then raise exception 'Informe o nome do cliente'; end if;
  v_fone := app.fone(p_cliente->>'whatsapp');
  if v_fone is null then raise exception 'Informe o WhatsApp do cliente'; end if;
  v_vend := nullif(p_cliente->>'vendedor_id', '')::uuid;
  if v_vend is not null and not exists (select 1 from app.usuarios where id = v_vend and vende) then
    raise exception 'Vendedor inválido';
  end if;
  select nome into v_outro from app.clientes where whatsapp = v_fone and (v_id is null or id <> v_id);
  if found then raise exception 'Já existe um cliente com esse WhatsApp: %', v_outro; end if;

  if v_id is null then
    insert into app.clientes (nome, whatsapp, vendedor_id, tam_camisa, tam_calca, tam_paleto, observacoes)
    values (v_nome, v_fone, v_vend, nullif(trim(p_cliente->>'tam_camisa'), ''), nullif(trim(p_cliente->>'tam_calca'), ''),
            nullif(trim(p_cliente->>'tam_paleto'), ''), nullif(trim(p_cliente->>'observacoes'), ''))
    returning * into r;
  else
    update app.clientes set nome = v_nome, whatsapp = v_fone, vendedor_id = v_vend,
      tam_camisa = nullif(trim(p_cliente->>'tam_camisa'), ''), tam_calca = nullif(trim(p_cliente->>'tam_calca'), ''),
      tam_paleto = nullif(trim(p_cliente->>'tam_paleto'), ''), observacoes = nullif(trim(p_cliente->>'observacoes'), ''),
      atualizado_em = now()
    where id = v_id returning * into r;
    if not found then raise exception 'Cliente não encontrado'; end if;
  end if;
  return app.cliente_json(r);
end $$;

create or replace function public.excluir_cliente(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v_nome text;
begin
  u := app.exigir_admin(p_token);
  select nome into v_nome from app.clientes where id = p_id;
  if not found then raise exception 'Cliente não encontrado'; end if;
  if exists (select 1 from app.ajustes where cliente_id = p_id and status in ('aguardando','alfaiate','pronto')) then
    raise exception 'Este cliente tem ajuste em andamento. Finalize ou cancele antes de excluir.';
  end if;
  update app.vendas set cliente_nome = v_nome where cliente_id = p_id;
  delete from app.clientes where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- AJUSTES (alfaiataria) -----------------------------------------------
create or replace function public.listar_ajustes(p_token text, p_filtro text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v_status text[];
begin
  u := app.usuario_da_sessao(p_token);
  v_status := case coalesce(p_filtro, 'abertos')
    when 'abertos' then array['aguardando','alfaiate','pronto']
    when 'entregue' then array['entregue']
    when 'cancelado' then array['cancelado']
    else null end;
  return app.ajustes_json(u.papel = 'admin', u.id, v_status, null,
                          case when coalesce(p_filtro, 'abertos') = 'abertos' then 1000 else 300 end);
end $$;

create or replace function public.salvar_ajuste(p_token text, p_ajuste jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; a record; v_id uuid; v_cli uuid; v_vend uuid;
begin
  u := app.exigir_admin(p_token);
  select * into a from app.validar_ajuste(p_ajuste);
  v_id := nullif(p_ajuste->>'id', '')::uuid;
  if v_id is null then
    v_cli := nullif(p_ajuste->>'cliente_id', '')::uuid;
    if v_cli is null or not exists (select 1 from app.clientes where id = v_cli) then
      raise exception 'Selecione o cliente';
    end if;
    v_vend := coalesce(nullif(p_ajuste->>'vendedor_id', '')::uuid, (select vendedor_id from app.clientes where id = v_cli));
    insert into app.ajustes (cliente_id, vendedor_id, peca, servicos, descricao, data_cliente, data_alfaiate,
                             status, enviado_em, criado_por)
    values (v_cli, v_vend, a.peca, a.servicos, a.descricao, a.d_cli, a.d_alf,
            case when coalesce((p_ajuste->>'enviado')::boolean, false) then 'alfaiate' else 'aguardando' end,
            case when coalesce((p_ajuste->>'enviado')::boolean, false) then now() end, u.id)
    returning id into v_id;
  else
    update app.ajustes set peca = a.peca, servicos = a.servicos, descricao = a.descricao,
           data_cliente = a.d_cli, data_alfaiate = a.d_alf
     where id = v_id;
    if not found then raise exception 'Ajuste não encontrado'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.mudar_status_ajuste(p_token text, p_id uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios;
begin
  u := app.exigir_admin(p_token);
  if p_status not in ('aguardando','alfaiate','pronto','entregue','cancelado') then
    raise exception 'Status inválido';
  end if;
  update app.ajustes set
    status = p_status,
    enviado_em  = case when p_status = 'alfaiate' then coalesce(enviado_em, now())
                       when p_status = 'aguardando' then null else enviado_em end,
    pronto_em   = case when p_status = 'pronto' then coalesce(pronto_em, now())
                       when p_status in ('aguardando','alfaiate') then null else pronto_em end,
    avisado_em  = case when p_status in ('aguardando','alfaiate') then null else avisado_em end,
    entregue_em = case when p_status = 'entregue' then coalesce(entregue_em, now())
                       when p_status <> 'entregue' then null else entregue_em end
  where id = p_id;
  if not found then raise exception 'Ajuste não encontrado'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- Marca que o cliente foi avisado pelo WhatsApp (admin ou o vendedor do ajuste)
create or replace function public.marcar_avisado(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios;
begin
  u := app.usuario_da_sessao(p_token);
  update app.ajustes set avisado_em = now()
   where id = p_id and (u.papel = 'admin' or vendedor_id = u.id);
  if not found then raise exception 'Ajuste não encontrado'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- METAS ---------------------------------------------------------------
create or replace function public.listar_metas(p_token text, p_ano int, p_mes int) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios;
begin
  u := app.usuario_da_sessao(p_token);
  return (select coalesce(jsonb_agg(jsonb_build_object('vendedor_id', vendedor_id, 'valor', valor)), '[]'::jsonb)
          from app.metas where ano = p_ano and mes = p_mes
            and (u.papel = 'admin' or vendedor_id = u.id or vendedor_id is null));
end $$;

create or replace function public.salvar_metas(p_token text, p_ano int, p_mes int, p_metas jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; m jsonb; v_vend uuid; v_valor numeric;
begin
  u := app.exigir_admin(p_token);
  if p_mes not between 1 and 12 or p_ano not between 2000 and 2100 then raise exception 'Mês inválido'; end if;
  if jsonb_typeof(p_metas) is distinct from 'array' then raise exception 'Metas inválidas'; end if;
  for m in select * from jsonb_array_elements(p_metas) loop
    v_vend := nullif(m->>'vendedor_id', '')::uuid;
    v_valor := round(coalesce(nullif(m->>'valor', '')::numeric, 0), 2);
    if v_valor < 0 then raise exception 'Meta não pode ser negativa'; end if;
    if v_vend is not null and not exists (select 1 from app.usuarios where id = v_vend and vende) then
      raise exception 'Vendedor inválido';
    end if;
    delete from app.metas where ano = p_ano and mes = p_mes and vendedor_id is not distinct from v_vend;
    if v_valor > 0 then
      insert into app.metas (ano, mes, vendedor_id, valor) values (p_ano, p_mes, v_vend, v_valor);
    end if;
  end loop;
  return public.listar_metas(p_token, p_ano, p_mes);
end $$;

-- PAINEL (dashboard) --------------------------------------------------
create or replace function public.painel(p_token text, p_ano int, p_mes int) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare
  u app.usuarios; v_admin boolean; v_ini date; v_fim date; v_hoje date := app.hoje();
  v_sem_ini date; v_dias int; v_rest int; v_filtro uuid;
  v_meta_loja numeric; v_soma_metas numeric; r jsonb;
begin
  u := app.usuario_da_sessao(p_token);
  v_admin := u.papel = 'admin';
  v_filtro := case when v_admin then null else u.id end;
  if p_mes not between 1 and 12 or p_ano not between 2000 and 2100 then raise exception 'Mês inválido'; end if;
  v_ini := make_date(p_ano, p_mes, 1);
  v_fim := (v_ini + interval '1 month' - interval '1 day')::date;
  v_dias := v_fim - v_ini + 1;
  v_rest := case when v_hoje < v_ini then v_dias when v_hoje > v_fim then 0 else v_fim - v_hoje + 1 end;
  v_sem_ini := date_trunc('week', v_hoje)::date;   -- segunda-feira

  select valor into v_meta_loja from app.metas where ano = p_ano and mes = p_mes and vendedor_id is null;
  select coalesce(sum(m.valor), 0) into v_soma_metas from app.metas m
    join app.usuarios x on x.id = m.vendedor_id where m.ano = p_ano and m.mes = p_mes;

  r := jsonb_build_object(
    'periodo', jsonb_build_object('ano', p_ano, 'mes', p_mes, 'inicio', v_ini, 'fim', v_fim, 'hoje', v_hoje,
                                  'dias_mes', v_dias, 'dias_restantes', v_rest, 'semana_inicio', v_sem_ini),
    'usuario', app.usuario_json(u),

    'loja', (select jsonb_build_object(
        'meta', coalesce(v_meta_loja, v_soma_metas),
        'meta_definida', v_meta_loja is not null,
        'vendido_mes', coalesce(sum(v.total) filter (where v.data between v_ini and v_fim), 0),
        'vendido_antes_hoje', coalesce(sum(v.total) filter (where v.data between v_ini and v_fim and v.data < v_hoje), 0),
        'qtd_mes', count(*) filter (where v.data between v_ini and v_fim),
        'vendido_hoje', coalesce(sum(v.total) filter (where v.data = v_hoje), 0),
        'qtd_hoje', count(*) filter (where v.data = v_hoje),
        'vendido_semana', coalesce(sum(v.total) filter (where v.data between v_sem_ini and v_hoje), 0),
        'pecas_mes', (select coalesce(sum(i.quantidade), 0) from app.venda_itens i join app.vendas v2 on v2.id = i.venda_id
                       where not v2.cancelada and v2.data between v_ini and v_fim)
      ) from app.vendas v
      where not v.cancelada and (v.data between v_ini and v_fim or v.data between v_sem_ini and v_hoje)),

    'vendedores', (select coalesce(jsonb_agg(x order by x.vendido_mes desc, x.nome), '[]'::jsonb) from (
        select uv.id, uv.nome, uv.ativo,
               coalesce((select m.valor from app.metas m where m.vendedor_id = uv.id and m.ano = p_ano and m.mes = p_mes), 0) as meta,
               coalesce(sum(v.total) filter (where v.data between v_ini and v_fim), 0) as vendido_mes,
               coalesce(sum(v.total) filter (where v.data between v_ini and v_fim and v.data < v_hoje), 0) as vendido_antes_hoje,
               count(v.id) filter (where v.data between v_ini and v_fim) as qtd_mes,
               coalesce(sum(v.total) filter (where v.data = v_hoje), 0) as vendido_hoje,
               count(v.id) filter (where v.data = v_hoje) as qtd_hoje,
               coalesce(sum(v.total) filter (where v.data between v_sem_ini and v_hoje), 0) as vendido_semana,
               count(v.id) filter (where v.data between v_sem_ini and v_hoje) as qtd_semana,
               (select coalesce(sum(i.quantidade), 0) from app.venda_itens i join app.vendas v2 on v2.id = i.venda_id
                 where v2.vendedor_id = uv.id and not v2.cancelada and v2.data between v_ini and v_fim) as pecas_mes
        from app.usuarios uv
        left join app.vendas v on v.vendedor_id = uv.id and not v.cancelada
              and (v.data between v_ini and v_fim or v.data between v_sem_ini and v_hoje)
        where uv.vende
          and (uv.ativo or exists (select 1 from app.vendas v3 where v3.vendedor_id = uv.id and v3.data between v_ini and v_fim))
        group by uv.id, uv.nome, uv.ativo
      ) x),

    'por_dia', (select coalesce(jsonb_agg(jsonb_build_object('dia', d::date, 'total', coalesce(t.total, 0), 'qtd', coalesce(t.qtd, 0)) order by d), '[]'::jsonb)
      from generate_series(v_ini, v_fim, interval '1 day') d
      left join (select v.data, sum(v.total) as total, count(*) as qtd from app.vendas v
                 where not v.cancelada and v.data between v_ini and v_fim and (v_filtro is null or v.vendedor_id = v_filtro)
                 group by v.data) t on t.data = d::date),

    'produtos', (select coalesce(jsonb_agg(x order by x.qtd desc, x.total desc), '[]'::jsonb) from (
        select i.produto_nome as nome, sum(i.quantidade) as qtd, sum(i.quantidade * i.valor_unit) as total
        from app.venda_itens i join app.vendas v on v.id = i.venda_id
        where not v.cancelada and v.data between v_ini and v_fim and (v_filtro is null or v.vendedor_id = v_filtro)
        group by i.produto_nome order by sum(i.quantidade) desc limit 12) x),

    'pagamentos', (select coalesce(jsonb_agg(x order by x.total desc), '[]'::jsonb) from (
        select v.forma_pagamento as forma, count(*) as qtd, sum(v.total) as total
        from app.vendas v where not v.cancelada and v.data between v_ini and v_fim and (v_filtro is null or v.vendedor_id = v_filtro)
        group by v.forma_pagamento) x),

    'ajustes', app.ajustes_json(v_admin, u.id, array['aguardando','alfaiate','pronto'], null, 500),

    'ultimas_vendas', (select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) from (
        select v.id, v.numero, v.data, v.criado_em, v.total, v.forma_pagamento, uv.nome as vendedor_nome,
               coalesce(c.nome, v.cliente_nome) as cliente_nome,
               (select string_agg(i.quantidade || 'x ' || i.produto_nome, ', ' order by i.ordem) from app.venda_itens i where i.venda_id = v.id) as resumo
        from app.vendas v join app.usuarios uv on uv.id = v.vendedor_id left join app.clientes c on c.id = v.cliente_id
        where not v.cancelada and (v_filtro is null or v.vendedor_id = v_filtro)
        order by v.criado_em desc limit 8) x),

    'clientes_novos_mes', (select count(*) from app.clientes c
        where (c.criado_em at time zone 'America/Sao_Paulo')::date between v_ini and v_fim
          and (v_filtro is null or c.vendedor_id = v_filtro))
  );
  return r;
end $$;

-- EQUIPE (usuários) ---------------------------------------------------
create or replace function public.listar_usuarios(p_token text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios;
begin
  u := app.exigir_admin(p_token);
  return (select coalesce(jsonb_agg(app.usuario_json(x) order by x.papel, x.nome), '[]'::jsonb) from app.usuarios x);
end $$;

create or replace function public.salvar_usuario(p_token text, p_dados jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; r app.usuarios; v_id uuid; v_nome text; v_login text; v_papel text; v_senha text;
        v_vende boolean; v_ativo boolean;
begin
  u := app.exigir_admin(p_token);
  v_id := nullif(p_dados->>'id', '')::uuid;
  v_nome := nullif(trim(p_dados->>'nome'), '');
  v_login := lower(trim(coalesce(p_dados->>'usuario', '')));
  v_papel := coalesce(nullif(p_dados->>'papel', ''), 'vendedor');
  v_vende := coalesce((p_dados->>'vende')::boolean, true);
  v_ativo := coalesce((p_dados->>'ativo')::boolean, true);
  v_senha := nullif(p_dados->>'senha', '');
  if v_nome is null then raise exception 'Informe o nome'; end if;
  if v_login !~ '^[a-z0-9._-]{3,30}$' then
    raise exception 'Usuário deve ter de 3 a 30 letras minúsculas, números, ponto, hífen ou _ (sem espaço e sem acento)';
  end if;
  if v_papel not in ('admin','vendedor') then raise exception 'Perfil inválido'; end if;
  if v_senha is not null and length(v_senha) < 6 then raise exception 'A senha precisa ter pelo menos 6 caracteres'; end if;
  if exists (select 1 from app.usuarios where usuario = v_login and (v_id is null or id <> v_id)) then
    raise exception 'Já existe alguém com esse usuário';
  end if;

  if v_id is null then
    if v_senha is null then raise exception 'Defina uma senha inicial'; end if;
    insert into app.usuarios (nome, usuario, senha_hash, papel, vende, ativo, trocar_senha)
    values (v_nome, v_login, extensions.crypt(v_senha, extensions.gen_salt('bf', 10)), v_papel, v_vende, v_ativo, true)
    returning * into r;
  else
    if v_id = u.id and (v_papel <> 'admin' or not v_ativo) then
      raise exception 'Você não pode remover o seu próprio acesso de administrador';
    end if;
    update app.usuarios set nome = v_nome, usuario = v_login, papel = v_papel, vende = v_vende, ativo = v_ativo,
           senha_hash = case when v_senha is not null then extensions.crypt(v_senha, extensions.gen_salt('bf', 10)) else senha_hash end,
           trocar_senha = case when v_senha is not null then true else trocar_senha end,
           tentativas = case when v_senha is not null then 0 else tentativas end,
           bloqueado_ate = case when v_senha is not null then null else bloqueado_ate end
     where id = v_id returning * into r;
    if not found then raise exception 'Usuário não encontrado'; end if;
    if v_senha is not null or not v_ativo then
      delete from app.sessoes where usuario_id = v_id and (v_id <> u.id);
    end if;
  end if;
  return app.usuario_json(r);
end $$;

-- PRODUTOS ------------------------------------------------------------
create or replace function public.salvar_produto(p_token text, p_dados jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v_id uuid; v_nome text;
begin
  u := app.exigir_admin(p_token);
  v_id := nullif(p_dados->>'id', '')::uuid;
  v_nome := nullif(trim(p_dados->>'nome'), '');
  if v_nome is null then raise exception 'Informe o nome do produto'; end if;
  if exists (select 1 from app.produtos where lower(nome) = lower(v_nome) and (v_id is null or id <> v_id)) then
    raise exception 'Já existe um produto com esse nome';
  end if;
  if v_id is null then
    insert into app.produtos (nome, categoria, ajustavel, ativo, ordem)
    values (v_nome, coalesce(nullif(trim(p_dados->>'categoria'), ''), 'Outros'),
            coalesce((p_dados->>'ajustavel')::boolean, false), coalesce((p_dados->>'ativo')::boolean, true),
            coalesce(nullif(p_dados->>'ordem', '')::int, 100))
    returning id into v_id;
  else
    update app.produtos set nome = v_nome, categoria = coalesce(nullif(trim(p_dados->>'categoria'), ''), 'Outros'),
           ajustavel = coalesce((p_dados->>'ajustavel')::boolean, false), ativo = coalesce((p_dados->>'ativo')::boolean, true),
           ordem = coalesce(nullif(p_dados->>'ordem', '')::int, ordem)
     where id = v_id;
    if not found then raise exception 'Produto não encontrado'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
revoke all on all functions in schema app from public;

-- search_path fixo também nas funções internas (recomendação do Supabase)
do $$
declare f text;
begin
  for f in
    select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.prokind = 'f'
  loop
    execute format('alter function %s set search_path = app, public, extensions, pg_temp', f);
  end loop;
end $$;

do $$
declare f text;
begin
  for f in
    select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'login','logout','trocar_senha','dados_base','registrar_venda','cancelar_venda','listar_vendas',
      'listar_clientes','cliente_detalhe','salvar_cliente','excluir_cliente','listar_ajustes','salvar_ajuste',
      'mudar_status_ajuste','marcar_avisado','listar_metas','salvar_metas','painel','listar_usuarios',
      'salvar_usuario','salvar_produto')
  loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('grant execute on function %s to anon', f);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;

-- Recarrega o cache da API (Supabase/PostgREST)
notify pgrst, 'reload schema';

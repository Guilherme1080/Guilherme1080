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

-- ---------------------------------------------------------------------
-- Fidelidade (v2): aniversário, cashback, lembretes pós-venda, delta
-- ---------------------------------------------------------------------
alter table app.clientes add column if not exists nasc_dia int;
alter table app.clientes add column if not exists nasc_mes int;
alter table app.clientes add column if not exists nasc_ano int;   -- opcional
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'clientes_nasc_chk') then
    alter table app.clientes add constraint clientes_nasc_chk check (
      (nasc_dia is null and nasc_mes is null and nasc_ano is null)
      or (nasc_dia between 1 and 31 and nasc_mes between 1 and 12 and (nasc_ano is null or nasc_ano between 1900 and 2100)));
  end if;
end $$;
create index if not exists clientes_nasc_idx on app.clientes (nasc_mes, nasc_dia);

-- total = subtotal - desconto - cashback_usado (o que o cliente realmente pagou)
alter table app.vendas add column if not exists cashback_usado numeric(12,2) not null default 0;

-- Configurações da loja (uma linha só). Valores ausentes usam app.cfg_padrao().
create table if not exists app.config (
  id             int primary key default 1 check (id = 1),
  dados          jsonb not null default '{}'::jsonb,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references app.usuarios(id) on delete set null
);

-- Cupons de cashback. Cada cupom vale uma vez só (depois de usado, morre).
create table if not exists app.cashbacks (
  id              uuid primary key default gen_random_uuid(),
  codigo          text not null unique,
  cliente_id      uuid not null references app.clientes(id) on delete cascade,
  venda_origem_id uuid references app.vendas(id) on delete set null,
  origem          text not null default 'venda' check (origem in ('venda','saldo','estorno')),
  pct             numeric(5,2),
  base            numeric(12,2),                 -- valor da compra que gerou o cashback
  valor           numeric(12,2) not null check (valor > 0),
  status          text not null default 'ativo' check (status in ('ativo','usado','cancelado')),
  expira_em       date,                          -- null = não vence
  criado_em       timestamptz not null default now(),
  enviado_em      timestamptz,                   -- quando o cupom foi enviado no WhatsApp
  usado_em        timestamptz,
  venda_uso_id    uuid references app.vendas(id) on delete set null,
  valor_abatido   numeric(12,2),                 -- quanto deste cupom foi descontado na venda de uso
  cancelado_em    timestamptz,
  motivo          text
);
create index if not exists cashbacks_cliente_idx on app.cashbacks (cliente_id, status);
create index if not exists cashbacks_origem_idx on app.cashbacks (venda_origem_id);
create index if not exists cashbacks_uso_idx on app.cashbacks (venda_uso_id);

-- Lembretes já enviados (ou pulados): pós-venda (por venda) e aniversário (por cliente/ano)
create table if not exists app.lembretes_feitos (
  id         uuid primary key default gen_random_uuid(),
  tipo       text not null check (tipo in ('agradecimento','oferta','chopp','cashback','aniversario')),
  venda_id   uuid references app.vendas(id) on delete cascade,
  cliente_id uuid references app.clientes(id) on delete cascade,
  ano        int,
  acao       text not null check (acao in ('enviado','pulado')),
  feito_em   timestamptz not null default now(),
  feito_por  uuid references app.usuarios(id) on delete set null
);
create unique index if not exists lembretes_venda_uidx on app.lembretes_feitos (tipo, venda_id) where venda_id is not null;
create unique index if not exists lembretes_aniv_uidx on app.lembretes_feitos (cliente_id, ano) where tipo = 'aniversario';

-- Delta: % do vendedor sobre vendas no Pix sem desconto
create table if not exists app.delta_solicitacoes (
  id               uuid primary key default gen_random_uuid(),
  numero           bigint generated always as identity unique,
  vendedor_id      uuid not null references app.usuarios(id),
  status           text not null default 'pendente' check (status in ('pendente','pago','recusado','cancelado')),
  valor_solicitado numeric(12,2) not null default 0,
  valor_pago       numeric(12,2),
  qtd              int not null default 0,
  periodo_de       date,
  periodo_ate      date,
  obs_vendedor     text,
  obs_admin        text,
  criado_em        timestamptz not null default now(),
  decidido_em      timestamptz,
  decidido_por     uuid references app.usuarios(id) on delete set null
);
create index if not exists delta_sol_vend_idx on app.delta_solicitacoes (vendedor_id, status);

create table if not exists app.delta_lancamentos (
  id                uuid primary key default gen_random_uuid(),
  numero            bigint generated always as identity unique,
  vendedor_id       uuid not null references app.usuarios(id),
  venda_id          uuid references app.vendas(id) on delete set null,
  data_venda        date not null,
  cliente_nome      text,
  valor_venda       numeric(12,2) not null check (valor_venda > 0),
  pct               numeric(5,2) not null,
  valor_delta       numeric(12,2) not null,
  obs               text,
  status            text not null default 'acumulando' check (status in ('acumulando','solicitado','pago','recusado')),
  solicitacao_id    uuid references app.delta_solicitacoes(id) on delete set null,
  motivo_recusa     text,
  fotos_apagadas_em timestamptz,
  criado_em         timestamptz not null default now(),
  criado_por        uuid references app.usuarios(id) on delete set null
);
create index if not exists delta_lanc_vend_idx on app.delta_lancamentos (vendedor_id, status);
create index if not exists delta_lanc_sol_idx on app.delta_lancamentos (solicitacao_id);
create unique index if not exists delta_lanc_venda_uidx on app.delta_lancamentos (venda_id)
  where venda_id is not null and status <> 'recusado';

create table if not exists app.delta_arquivos (
  id            uuid primary key default gen_random_uuid(),
  lancamento_id uuid not null references app.delta_lancamentos(id) on delete cascade,
  tipo          text not null check (tipo in ('comprovante','boleta')),
  mime          text not null,
  nome          text,
  tamanho       int not null,
  dados         bytea not null,
  criado_em     timestamptz not null default now(),
  unique (lancamento_id, tipo)
);

-- v3: preço dos produtos, promoção leve X pague Y, brinde, sapato e trocas ----
alter table app.produtos add column if not exists preco        numeric(12,2);   -- preço de tabela
alter table app.produtos add column if not exists preco_minimo numeric(12,2);   -- até onde dá para negociar
alter table app.produtos add column if not exists promo_leve   int;             -- ex.: leve 4
alter table app.produtos add column if not exists promo_pague  int;             --        pague 3
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'produtos_promo_chk') then
    alter table app.produtos add constraint produtos_promo_chk check (
      (promo_leve is null and promo_pague is null)
      or (promo_pague >= 1 and promo_leve > promo_pague and promo_leve <= 20));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produtos_preco_chk') then
    alter table app.produtos add constraint produtos_preco_chk check (
      (preco is null or preco >= 0) and (preco_minimo is null or preco_minimo >= 0));
  end if;
end $$;

alter table app.venda_itens add column if not exists brinde boolean not null default false;  -- peça grátis da promoção
alter table app.venda_itens add column if not exists preco_tabela numeric(12,2);   -- preço de tabela do produto no dia da venda
alter table app.clientes    add column if not exists tam_sapato text;

create table if not exists app.trocas (
  id                  uuid primary key default gen_random_uuid(),
  numero              bigint generated always as identity unique,
  data                date not null,
  vendedor_id         uuid not null references app.usuarios(id),
  cliente_id          uuid references app.clientes(id) on delete set null,
  cliente_nome        text,
  venda_id            uuid references app.vendas(id) on delete set null,   -- venda de origem (opcional)
  motivo              text,
  valor_entrou        numeric(12,2) not null default 0,   -- peças que voltaram para a loja
  valor_saiu          numeric(12,2) not null default 0,   -- peças que o cliente levou
  diferenca           numeric(12,2) not null default 0,   -- saiu − entrou (+ cliente paga, − loja devolve)
  forma               text,                                -- como a diferença foi acertada
  parcelas            int,
  observacoes         text,
  cancelada           boolean not null default false,
  cancelada_em        timestamptz,
  motivo_cancelamento text,
  criado_por          uuid references app.usuarios(id) on delete set null,
  criado_em           timestamptz not null default now()
);
create index if not exists trocas_data_idx on app.trocas (data);
create index if not exists trocas_cliente_idx on app.trocas (cliente_id);

create table if not exists app.troca_itens (
  id           uuid primary key default gen_random_uuid(),
  troca_id     uuid not null references app.trocas(id) on delete cascade,
  tipo         text not null check (tipo in ('entrou','saiu')),
  produto_id   uuid references app.produtos(id) on delete set null,
  produto_nome text not null,
  tamanho      text,
  quantidade   int not null check (quantidade > 0),
  valor_unit   numeric(12,2) not null check (valor_unit >= 0),
  ordem        int not null default 0
);
create index if not exists troca_itens_troca_idx on app.troca_itens (troca_id);

-- v4: a diferença paga pelo cliente numa troca vira uma venda do vendedor
alter table app.trocas add column if not exists venda_diferenca_id uuid references app.vendas(id) on delete set null;

-- Defesa extra: RLS ligado e sem políticas = nenhum acesso direto às tabelas.
alter table app.trocas             enable row level security;
alter table app.troca_itens        enable row level security;
alter table app.config             enable row level security;
alter table app.cashbacks          enable row level security;
alter table app.lembretes_feitos   enable row level security;
alter table app.delta_solicitacoes enable row level security;
alter table app.delta_lancamentos  enable row level security;
alter table app.delta_arquivos     enable row level security;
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
    'tam_camisa', c.tam_camisa, 'tam_calca', c.tam_calca, 'tam_paleto', c.tam_paleto, 'tam_sapato', c.tam_sapato,
    'observacoes', c.observacoes, 'criado_em', c.criado_em,
    'nasc_dia', c.nasc_dia, 'nasc_mes', c.nasc_mes, 'nasc_ano', c.nasc_ano) end
$$;

-- Guelta não aceita desconto: venda com peça abaixo do preço de tabela não entra.
create or replace function app.venda_abaixo_tabela(p_venda uuid) returns boolean
language sql stable as $$
  select exists (select 1 from app.venda_itens i
                  where i.venda_id = p_venda and not i.brinde
                    and i.preco_tabela is not null and i.valor_unit < i.preco_tabela)
$$;

-- Configurações padrão da loja (o administrador pode mudar em Configurações).
create or replace function app.cfg_padrao() returns jsonb
language sql immutable as $$
  select jsonb_build_object(
    'cashback_ativo', true,
    'cashback_pct', 10,                 -- % da compra que volta como cashback
    'cashback_min_pago_pct', 63,        -- na próxima compra o cliente paga no mínimo 63% (cashback cobre até 37%)
    'cashback_validade_dias', 45,       -- 0 = não vence
    'delta_pct', 3,                     -- % do vendedor nas vendas elegíveis
    'delta_formas', jsonb_build_array('Pix'),
    'delta_fotos_dias', 20,             -- fotos de deltas pagos são apagadas depois de N dias
    'delta_prazo_dias', 21,             -- prazo (aviso) para solicitar a guelta, contado do 1º lançamento acumulado
    'lembretes', jsonb_build_object(
      'agradecimento', jsonb_build_object('ativo', true, 'dias', 4),
      'oferta',        jsonb_build_object('ativo', true, 'dias', 15),
      'chopp',         jsonb_build_object('ativo', true, 'dias', 30),
      'cashback',      jsonb_build_object('ativo', true, 'dias', 45)),
    'lembretes_atraso_max', 10,         -- lembrete não enviado continua na lista por até N dias
    'aniversario_antecedencia', 7,
    'mensagens', '{}'::jsonb)
$$;

create or replace function app.cfg() returns jsonb
language sql stable as $$
  select p || s || jsonb_build_object('lembretes', (p->'lembretes') || coalesce(s->'lembretes', '{}'::jsonb))
  from (select app.cfg_padrao() as p,
               coalesce((select dados from app.config where id = 1), '{}'::jsonb) as s) x
$$;

-- Aniversário: lê {nasc_dia, nasc_mes, nasc_ano} (ano opcional) e valida.
create or replace function app.ler_nascimento(c jsonb, out dia int, out mes int, out ano int)
language plpgsql as $$
declare d date;
begin
  begin
    dia := nullif(c->>'nasc_dia', '')::int;
    mes := nullif(c->>'nasc_mes', '')::int;
    ano := nullif(c->>'nasc_ano', '')::int;
  exception when others then
    raise exception 'Data de aniversário inválida';
  end;
  if dia is null and mes is null then ano := null; return; end if;
  if dia is null or mes is null then raise exception 'Data de aniversário incompleta: informe dia e mês'; end if;
  begin
    d := make_date(coalesce(ano, 2000), mes, dia);
  exception when others then
    raise exception 'Data de aniversário inválida';
  end;
  if ano is not null and (ano < 1900 or d > app.hoje()) then raise exception 'Ano de nascimento inválido'; end if;
end $$;

-- Data do aniversário num ano (29/02 vira 28/02 em ano não bissexto).
create or replace function app.aniv_data(p_dia int, p_mes int, p_ano int) returns date
language sql immutable as $$
  select make_date(p_ano, p_mes,
    case when p_mes = 2 and p_dia = 29 and not (p_ano % 4 = 0 and (p_ano % 100 <> 0 or p_ano % 400 = 0)) then 28 else p_dia end)
$$;

-- Cupom: normaliza o que foi digitado ("mw-7kq 3p" -> "MW7KQ3P").
create or replace function app.norm_cupom(t text) returns text
language sql immutable as $$
  select upper(regexp_replace(coalesce(t, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

create or replace function app.gerar_codigo_cupom() returns text
language plpgsql volatile as $$
declare alfa text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; b bytea; i int;
begin
  loop
    b := extensions.gen_random_bytes(5);
    c := 'MW';
    for i in 0..4 loop
      c := c || substr(alfa, (get_byte(b, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from app.cashbacks where codigo = c);
  end loop;
  return c;
end $$;

create or replace function app.cupom_valido(cb app.cashbacks) returns boolean
language sql stable as $$
  select cb.status = 'ativo' and (cb.expira_em is null or cb.expira_em >= app.hoje())
$$;

create or replace function app.cupom_json(cb app.cashbacks) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', cb.id, 'codigo', cb.codigo, 'cliente_id', cb.cliente_id, 'valor', cb.valor, 'origem', cb.origem,
    'pct', cb.pct, 'base', cb.base, 'status', cb.status,
    'situacao', case when cb.status = 'ativo' and cb.expira_em < app.hoje() then 'expirado' else cb.status end,
    'expira_em', cb.expira_em, 'criado_em', cb.criado_em, 'enviado_em', cb.enviado_em, 'usado_em', cb.usado_em,
    'valor_abatido', cb.valor_abatido, 'cancelado_em', cb.cancelado_em, 'motivo', cb.motivo,
    'venda_origem_id', cb.venda_origem_id,
    'venda_origem_numero', (select v.numero from app.vendas v where v.id = cb.venda_origem_id),
    'venda_origem_data', (select v.data from app.vendas v where v.id = cb.venda_origem_id),
    'venda_uso_id', cb.venda_uso_id,
    'venda_uso_numero', (select v.numero from app.vendas v where v.id = cb.venda_uso_id))
$$;

-- Resumo do cashback disponível de um cliente.
create or replace function app.cashback_cliente(p_cliente uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'valor', coalesce(sum(cb.valor), 0),
    'qtd', count(*),
    'codigos', coalesce(jsonb_agg(cb.codigo order by cb.expira_em nulls last, cb.criado_em), '[]'::jsonb),
    'expira_em', min(cb.expira_em))
  from app.cashbacks cb
  where cb.cliente_id = p_cliente and cb.status = 'ativo' and (cb.expira_em is null or cb.expira_em >= app.hoje())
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
declare r app.clientes; v_nome text; v_fone text; n record;
begin
  v_nome := nullif(trim(c->>'nome'), '');
  if v_nome is null then raise exception 'Informe o nome do cliente'; end if;
  v_fone := app.fone(c->>'whatsapp');
  if v_fone is null then raise exception 'Informe o WhatsApp do cliente'; end if;
  select * into n from app.ler_nascimento(c);
  select * into r from app.clientes where whatsapp = v_fone;
  if found then
    -- cliente já existia: completa o aniversário se ainda não tinha
    if r.nasc_dia is null and n.dia is not null then
      update app.clientes set nasc_dia = n.dia, nasc_mes = n.mes, nasc_ano = n.ano, atualizado_em = now()
       where id = r.id returning * into r;
    end if;
    return r;
  end if;
  insert into app.clientes (nome, whatsapp, vendedor_id, tam_camisa, tam_calca, tam_paleto, tam_sapato, observacoes,
                            nasc_dia, nasc_mes, nasc_ano)
  values (v_nome, v_fone, p_vendedor,
          nullif(trim(c->>'tam_camisa'), ''), nullif(trim(c->>'tam_calca'), ''),
          nullif(trim(c->>'tam_paleto'), ''), nullif(trim(c->>'tam_sapato'), ''), nullif(trim(c->>'observacoes'), ''),
          n.dia, n.mes, n.ano)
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
                   'ajustavel', ajustavel, 'ativo', ativo, 'ordem', ordem, 'preco', preco, 'preco_minimo', preco_minimo,
                   'promo_leve', promo_leve, 'promo_pague', promo_pague) order by ordem, nome), '[]'::jsonb)
                 from app.produtos),
    'config', app.cfg()
  );
end $$;

-- VENDAS --------------------------------------------------------------
create or replace function public.registrar_venda(p_token text, p_venda jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare
  u app.usuarios; v_vend app.usuarios; v_cli app.clientes; cfg jsonb := app.cfg();
  v_cli_nome text; v_data date; v_item jsonb; v_sub numeric := 0; v_desc numeric; v_base numeric; v_total numeric;
  v_id uuid; v_num bigint; v_aj jsonb; v_aj_id uuid; v_aj_num bigint; c jsonb;
  v_prod_id uuid; v_prod_nome text; v_qtd int; v_val numeric; v_ord int := 0; v_forma text; v_parc int;
  a record;
  v_codigos text[]; v_cod text; cb app.cashbacks; v_cb_disp numeric := 0; v_cb_max numeric := 0; v_cb numeric := 0;
  v_rest numeric; v_abate numeric; v_exp date; v_exp_nulo boolean := false;
  v_saldo app.cashbacks; v_novo app.cashbacks; v_pct numeric; v_valor_cb numeric; v_validade int;
  v_brinde boolean; pr record;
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
    v_brinde := coalesce((v_item->>'brinde')::boolean, false);
    v_val := case when v_brinde then 0 else nullif(v_item->>'valor_unit', '')::numeric end;
    if v_qtd < 1 or v_qtd > 999 then raise exception 'Quantidade inválida'; end if;
    if v_val is null or v_val < 0 then raise exception 'Informe o valor de cada peça'; end if;
    if v_brinde and nullif(v_item->>'produto_id', '') is null then
      raise exception 'A peça de brinde precisa ser de um produto com promoção';
    end if;
    v_sub := v_sub + v_qtd * round(v_val, 2);
  end loop;

  -- Promoção "leve X, pague Y": confere quantas peças podem sair de brinde em cada produto.
  -- O brinde sai com valor zero, mas conta como peça vendida (baixa de 4 peças na compra de 3).
  for pr in
    select p.id, p.nome, p.promo_leve, p.promo_pague,
           sum(x.qtd) filter (where not x.brinde) as pagas, sum(x.qtd) filter (where x.brinde) as brindes
      from (select nullif(i->>'produto_id', '')::uuid as produto_id,
                   coalesce(nullif(i->>'quantidade', '')::int, 1) as qtd,
                   coalesce((i->>'brinde')::boolean, false) as brinde
              from jsonb_array_elements(p_venda->'itens') i) x
      join app.produtos p on p.id = x.produto_id
     group by p.id
    having coalesce(sum(x.qtd) filter (where x.brinde), 0) > 0
  loop
    if pr.promo_leve is null then
      raise exception '% não está em promoção: a peça não pode sair de brinde', pr.nome;
    end if;
    if pr.brindes > floor(coalesce(pr.pagas, 0)::numeric / pr.promo_pague) * (pr.promo_leve - pr.promo_pague) then
      raise exception 'Promoção de % (leve %, pague %): com % peça(s) paga(s) o cliente ganha só % de brinde',
        pr.nome, pr.promo_leve, pr.promo_pague, coalesce(pr.pagas, 0),
        floor(coalesce(pr.pagas, 0)::numeric / pr.promo_pague)::int * (pr.promo_leve - pr.promo_pague);
    end if;
  end loop;

  v_desc := round(coalesce(nullif(p_venda->>'desconto', '')::numeric, 0), 2);
  if v_desc < 0 or v_desc > v_sub then raise exception 'Desconto inválido'; end if;
  v_base := v_sub - v_desc;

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
      -- completa o aniversário informado na venda, se o cliente ainda não tinha
      select * into a from app.ler_nascimento(c);
      if v_cli.nasc_dia is null and a.dia is not null then
        update app.clientes set nasc_dia = a.dia, nasc_mes = a.mes, nasc_ano = a.ano, atualizado_em = now()
         where id = v_cli.id returning * into v_cli;
      end if;
    elsif coalesce((c->>'cadastrar')::boolean, false) then
      v_cli := app.obter_ou_criar_cliente(c, v_vend.id);
    else
      v_cli_nome := nullif(trim(c->>'nome'), '');
    end if;
  end if;
  if v_cli.id is not null then v_cli_nome := v_cli.nome; end if;

  -- Cupons de cashback usados nesta compra
  v_codigos := coalesce(array(
    select distinct app.norm_cupom(x)
      from jsonb_array_elements_text(case when jsonb_typeof(p_venda->'cupons') = 'array' then p_venda->'cupons' else '[]'::jsonb end) x
     where app.norm_cupom(x) <> ''), '{}');
  if cardinality(v_codigos) > 0 then
    if v_cli.id is null then raise exception 'Para usar o cashback, selecione o cliente dono do cupom'; end if;
    foreach v_cod in array v_codigos loop
      select * into cb from app.cashbacks where codigo = v_cod for update;
      if not found then raise exception 'Cupom % não encontrado. Confira o código.', v_cod; end if;
      if cb.cliente_id <> v_cli.id then
        raise exception 'O cupom % é de outro cliente (%).', v_cod, (select nome from app.clientes where id = cb.cliente_id);
      end if;
      if cb.status = 'usado' then
        raise exception 'O cupom % já foi usado em %.', v_cod, to_char(cb.usado_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY');
      end if;
      if cb.status = 'cancelado' then raise exception 'O cupom % foi cancelado.', v_cod; end if;
      if cb.expira_em < app.hoje() then raise exception 'O cupom % venceu em %.', v_cod, to_char(cb.expira_em, 'DD/MM/YYYY'); end if;
      v_cb_disp := v_cb_disp + cb.valor;
      if cb.expira_em is null then v_exp_nulo := true; else v_exp := greatest(coalesce(v_exp, cb.expira_em), cb.expira_em); end if;
    end loop;
    -- o cliente paga no mínimo X% da compra; o cashback cobre só o resto
    v_cb_max := round(floor(v_base * (100 - (cfg->>'cashback_min_pago_pct')::numeric)) / 100, 2);
    v_cb := least(v_cb_disp, v_cb_max);
    if v_cb <= 0 then raise exception 'O valor da compra é baixo demais para usar o cashback'; end if;
  end if;
  v_total := v_base - v_cb;

  v_aj := p_venda->'ajuste';
  if v_aj is not null and jsonb_typeof(v_aj) <> 'object' then v_aj := null; end if;
  if v_aj is not null and v_cli.id is null then
    raise exception 'Para registrar ajuste, cadastre o cliente com WhatsApp';
  end if;

  insert into app.vendas (data, vendedor_id, cliente_id, cliente_nome, subtotal, desconto, cashback_usado, total,
                          forma_pagamento, parcelas, observacoes, criado_por)
  values (v_data, v_vend.id, v_cli.id, v_cli_nome, v_sub, v_desc, v_cb, v_total,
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
    v_brinde := coalesce((v_item->>'brinde')::boolean, false);
    insert into app.venda_itens (venda_id, produto_id, produto_nome, tamanho, quantidade, valor_unit, ordem, brinde, preco_tabela)
    values (v_id, v_prod_id, v_prod_nome, nullif(trim(v_item->>'tamanho'), ''),
            coalesce(nullif(v_item->>'quantidade', '')::int, 1),
            case when v_brinde then 0 else round((v_item->>'valor_unit')::numeric, 2) end, v_ord, v_brinde,
            (select preco from app.produtos where id = v_prod_id));
  end loop;

  -- Baixa dos cupons usados (cada cupom só vale uma vez). Sobra vira um cupom novo.
  if v_cb > 0 then
    v_rest := v_cb;
    for cb in select * from app.cashbacks where codigo = any (v_codigos) order by expira_em nulls last, criado_em loop
      v_abate := least(cb.valor, v_rest);
      v_rest := v_rest - v_abate;
      update app.cashbacks set status = 'usado', usado_em = now(), venda_uso_id = v_id, valor_abatido = v_abate
       where id = cb.id;
    end loop;
    if v_cb_disp - v_cb > 0 then
      insert into app.cashbacks (codigo, cliente_id, venda_origem_id, origem, valor, expira_em)
      values (app.gerar_codigo_cupom(), v_cli.id, v_id, 'saldo', v_cb_disp - v_cb, case when v_exp_nulo then null else v_exp end)
      returning * into v_saldo;
    end if;
  end if;

  -- Cashback desta compra (sobre o valor pago). Compra que usou cashback não gera cashback novo.
  if v_cli.id is not null and coalesce((cfg->>'cashback_ativo')::boolean, true) and v_total > 0 and v_cb = 0 then
    v_pct := coalesce((cfg->>'cashback_pct')::numeric, 0);
    v_valor_cb := round(v_total * v_pct / 100, 2);
    v_validade := coalesce((cfg->>'cashback_validade_dias')::int, 0);
    if v_valor_cb >= 0.01 then
      insert into app.cashbacks (codigo, cliente_id, venda_origem_id, origem, pct, base, valor, expira_em)
      values (app.gerar_codigo_cupom(), v_cli.id, v_id, 'venda', v_pct, v_total, v_valor_cb,
              case when v_validade > 0 then v_data + v_validade end)
      returning * into v_novo;
      -- Cashback acumulado: o saldo que o cliente já tinha ganha a mesma validade do cupom novo
      if v_novo.expira_em is not null then
        update app.cashbacks set expira_em = v_novo.expira_em
         where cliente_id = v_cli.id and status = 'ativo' and id <> v_novo.id
           and expira_em is not null and expira_em >= app.hoje() and expira_em < v_novo.expira_em;
      end if;
    end if;
  end if;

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
    'subtotal', v_sub, 'desconto', v_desc, 'cashback_usado', v_cb, 'forma_pagamento', v_forma,
    'vendedor_id', v_vend.id, 'vendedor_nome', v_vend.nome, 'ajuste_id', v_aj_id, 'ajuste_numero', v_aj_num,
    'cliente', app.cliente_json(v_cli),
    'cupom', case when v_novo.id is null then null else app.cupom_json(v_novo) end,
    'cupom_saldo', case when v_saldo.id is null then null else app.cupom_json(v_saldo) end,
    'cashback_saldo', case when v_cli.id is null then null else app.cashback_cliente(v_cli.id) end,
    'abaixo_tabela', app.venda_abaixo_tabela(v_id),
    'delta_elegivel', v_forma in (select jsonb_array_elements_text(cfg->'delta_formas')) and v_desc = 0 and v_cb = 0
                      and not app.venda_abaixo_tabela(v_id));
end $$;

create or replace function public.cancelar_venda(p_token text, p_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v app.vendas; v_avisos text[] := '{}'; v_saldo_usado int; r record;
begin
  u := app.exigir_admin(p_token);
  if coalesce(current_setting('app.cancelando_troca', true), '') <> '1'
     and exists (select 1 from app.trocas where venda_diferenca_id = p_id and not cancelada) then
    raise exception 'Esta venda é a diferença da troca #%. Para desfazer, cancele a troca em Trocas.',
      (select numero from app.trocas where venda_diferenca_id = p_id);
  end if;
  update app.vendas set cancelada = true, cancelada_em = now(), motivo_cancelamento = nullif(trim(p_motivo), '')
   where id = p_id and not cancelada returning * into v;
  if not found then raise exception 'Venda não encontrada ou já cancelada'; end if;
  update app.ajustes set status = 'cancelado'
   where venda_id = p_id and status in ('aguardando', 'alfaiate', 'pronto');

  -- Cashback gerado por esta venda deixa de valer
  if exists (select 1 from app.cashbacks where venda_origem_id = p_id and origem = 'venda' and status = 'usado') then
    v_avisos := v_avisos || 'O cashback gerado por esta venda já tinha sido usado pelo cliente.'::text;
  end if;
  select count(*) into v_saldo_usado from app.cashbacks where venda_origem_id = p_id and origem = 'saldo' and status = 'usado';
  update app.cashbacks set status = 'cancelado', cancelado_em = now(), motivo = 'Venda #' || v.numero || ' cancelada'
   where venda_origem_id = p_id and status = 'ativo';

  -- Cupons usados nesta venda voltam para o cliente
  if exists (select 1 from app.cashbacks where venda_uso_id = p_id) then
    if v_saldo_usado = 0 then
      update app.cashbacks set status = 'ativo', usado_em = null, venda_uso_id = null, valor_abatido = null
       where venda_uso_id = p_id;
    else
      -- a sobra já foi usada: devolve só o que foi abatido nesta venda, num cupom novo
      insert into app.cashbacks (codigo, cliente_id, origem, valor, expira_em, motivo)
      select app.gerar_codigo_cupom(), cliente_id, 'estorno', sum(valor_abatido),
             case when bool_or(expira_em is null) then null else max(expira_em) end,
             'Estorno da venda #' || v.numero
        from app.cashbacks where venda_uso_id = p_id
       group by cliente_id having sum(valor_abatido) > 0;
    end if;
    v_avisos := v_avisos || 'O cashback usado nesta venda voltou para o cliente.'::text;
  end if;

  -- Delta desta venda sai do saldo do vendedor
  for r in select * from app.delta_lancamentos where venda_id = p_id and status in ('acumulando', 'solicitado') loop
    update app.delta_lancamentos set status = 'recusado', motivo_recusa = 'Venda cancelada' where id = r.id;
    if r.solicitacao_id is not null then
      update app.delta_solicitacoes s
         set valor_solicitado = (select coalesce(sum(l.valor_delta), 0) from app.delta_lancamentos l where l.solicitacao_id = s.id and l.status = 'solicitado'),
             qtd = (select count(*) from app.delta_lancamentos l where l.solicitacao_id = s.id and l.status = 'solicitado')
       where s.id = r.solicitacao_id and s.status = 'pendente';
    end if;
    v_avisos := v_avisos || 'A guelta desta venda foi retirada do saldo do vendedor.'::text;
  end loop;
  if exists (select 1 from app.delta_lancamentos where venda_id = p_id and status = 'pago') then
    v_avisos := v_avisos || 'Atenção: a guelta desta venda já tinha sido paga ao vendedor.'::text;
  end if;

  return jsonb_build_object('ok', true, 'avisos', to_jsonb(v_avisos));
end $$;

create or replace function public.listar_vendas(p_token text, p_filtros jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v_de date; v_ate date; v_vend uuid; v_busca text; v_fone text; v_cli uuid;
        v_formas text[] := array(select jsonb_array_elements_text(app.cfg()->'delta_formas'));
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
                     'quantidade', i.quantidade, 'valor_unit', i.valor_unit, 'brinde', i.brinde) order by i.ordem), '[]'::jsonb)
              from app.venda_itens i where i.venda_id = v.id) as itens,
           (select count(*) from app.ajustes a where a.venda_id = v.id and a.status <> 'cancelado') as ajustes,
           v.cashback_usado,
           (select coalesce(jsonb_agg(jsonb_build_object('codigo', cb.codigo, 'valor', cb.valor, 'abatido', cb.valor_abatido)
                     order by cb.codigo), '[]'::jsonb) from app.cashbacks cb where cb.venda_uso_id = v.id) as cupons_usados,
           (select coalesce(jsonb_agg(app.cupom_json(cb) order by cb.origem desc), '[]'::jsonb)
              from app.cashbacks cb where cb.venda_origem_id = v.id) as cupons_gerados,
           app.venda_abaixo_tabela(v.id) as abaixo_tabela,
           (select t.numero from app.trocas t where t.venda_diferenca_id = v.id) as troca_numero,
           (v.forma_pagamento = any (v_formas) and v.desconto = 0 and v.cashback_usado = 0
            and not app.venda_abaixo_tabela(v.id)) as delta_elegivel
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
           c.tam_camisa, c.tam_calca, c.tam_paleto, c.tam_sapato, c.observacoes, c.criado_em,
           c.nasc_dia, c.nasc_mes, c.nasc_ano,
           (select coalesce(sum(cb.valor), 0) from app.cashbacks cb
             where cb.cliente_id = c.id and cb.status = 'ativo' and (cb.expira_em is null or cb.expira_em >= app.hoje())) as cashback,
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
    'ajustes', app.ajustes_json(u.papel = 'admin', u.id, null, p_id, 200),
    'trocas', public.listar_trocas(p_token, jsonb_build_object('de', '2000-01-01', 'ate', app.hoje(), 'cliente_id', p_id)),
    'cashback', app.cashback_cliente(p_id) || jsonb_build_object(
       'recebido', (select coalesce(sum(cb.valor), 0) from app.cashbacks cb where cb.cliente_id = p_id and cb.origem = 'venda' and cb.status <> 'cancelado'),
       'usado', (select coalesce(sum(cb.valor_abatido), 0) from app.cashbacks cb where cb.cliente_id = p_id and cb.status = 'usado'),
       'cupons', (select coalesce(jsonb_agg(app.cupom_json(cb) order by cb.criado_em desc), '[]'::jsonb)
                    from app.cashbacks cb where cb.cliente_id = p_id))
  );
end $$;

create or replace function public.salvar_cliente(p_token text, p_cliente jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; r app.clientes; v_id uuid; v_nome text; v_fone text; v_outro text; v_vend uuid; n record;
begin
  u := app.exigir_admin(p_token);
  select * into n from app.ler_nascimento(p_cliente);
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
    insert into app.clientes (nome, whatsapp, vendedor_id, tam_camisa, tam_calca, tam_paleto, tam_sapato, observacoes,
                              nasc_dia, nasc_mes, nasc_ano)
    values (v_nome, v_fone, v_vend, nullif(trim(p_cliente->>'tam_camisa'), ''), nullif(trim(p_cliente->>'tam_calca'), ''),
            nullif(trim(p_cliente->>'tam_paleto'), ''), nullif(trim(p_cliente->>'tam_sapato'), ''), nullif(trim(p_cliente->>'observacoes'), ''),
            n.dia, n.mes, n.ano)
    returning * into r;
  else
    update app.clientes set nome = v_nome, whatsapp = v_fone, vendedor_id = v_vend,
      tam_camisa = nullif(trim(p_cliente->>'tam_camisa'), ''), tam_calca = nullif(trim(p_cliente->>'tam_calca'), ''),
      tam_paleto = nullif(trim(p_cliente->>'tam_paleto'), ''), tam_sapato = nullif(trim(p_cliente->>'tam_sapato'), ''),
      observacoes = nullif(trim(p_cliente->>'observacoes'), ''),
      nasc_dia = n.dia, nasc_mes = n.mes, nasc_ano = n.ano,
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
declare u app.usuarios; v_id uuid; v_nome text; v_preco numeric; v_min numeric; v_leve int; v_pague int;
begin
  u := app.exigir_admin(p_token);
  v_id := nullif(p_dados->>'id', '')::uuid;
  v_nome := nullif(trim(p_dados->>'nome'), '');
  if v_nome is null then raise exception 'Informe o nome do produto'; end if;
  if exists (select 1 from app.produtos where lower(nome) = lower(v_nome) and (v_id is null or id <> v_id)) then
    raise exception 'Já existe um produto com esse nome';
  end if;
  v_preco := round(nullif(p_dados->>'preco', '')::numeric, 2);
  v_min := round(nullif(p_dados->>'preco_minimo', '')::numeric, 2);
  if v_preco < 0 or v_min < 0 then raise exception 'Preço inválido'; end if;
  if v_min is not null and v_preco is null then raise exception 'Informe o preço de tabela antes do preço mínimo'; end if;
  if v_min > v_preco then raise exception 'O preço mínimo não pode ser maior que o preço de tabela'; end if;
  v_leve := nullif(p_dados->>'promo_leve', '')::int;
  v_pague := nullif(p_dados->>'promo_pague', '')::int;
  if (v_leve is null) <> (v_pague is null) then raise exception 'Informe os dois números da promoção (leve e pague)'; end if;
  if v_leve is not null and (v_pague < 1 or v_leve <= v_pague or v_leve > 20) then
    raise exception 'Promoção inválida: o "leve" precisa ser maior que o "pague" (ex.: leve 4, pague 3)';
  end if;
  if v_id is null then
    insert into app.produtos (nome, categoria, ajustavel, ativo, ordem, preco, preco_minimo, promo_leve, promo_pague)
    values (v_nome, coalesce(nullif(trim(p_dados->>'categoria'), ''), 'Outros'),
            coalesce((p_dados->>'ajustavel')::boolean, false), coalesce((p_dados->>'ativo')::boolean, true),
            coalesce(nullif(p_dados->>'ordem', '')::int, 100), v_preco, v_min, v_leve, v_pague)
    returning id into v_id;
  else
    update app.produtos set nome = v_nome, categoria = coalesce(nullif(trim(p_dados->>'categoria'), ''), 'Outros'),
           ajustavel = coalesce((p_dados->>'ajustavel')::boolean, false), ativo = coalesce((p_dados->>'ativo')::boolean, true),
           ordem = coalesce(nullif(p_dados->>'ordem', '')::int, ordem),
           preco = v_preco, preco_minimo = v_min, promo_leve = v_leve, promo_pague = v_pague
     where id = v_id;
    if not found then raise exception 'Produto não encontrado'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- =====================================================================
-- FIDELIDADE (v2)
-- =====================================================================

-- CONFIGURAÇÕES -------------------------------------------------------
create or replace function public.obter_config(p_token text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios;
begin
  u := app.usuario_da_sessao(p_token);
  return app.cfg();
end $$;

create or replace function app.cfg_num(p jsonb, k text, v_min numeric, v_max numeric, rotulo text) returns numeric
language plpgsql as $$
declare n numeric;
begin
  begin
    n := (p->>k)::numeric;
  exception when others then
    raise exception '% inválido', rotulo;
  end;
  if n is null or n < v_min or n > v_max then
    raise exception '% precisa estar entre % e %', rotulo, v_min, v_max;
  end if;
  return n;
end $$;

create or replace function public.salvar_config(p_token text, p_cfg jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; d jsonb; t text; l jsonb := '{}'::jsonb; m jsonb := '{}'::jsonb; k text; txt text;
        v_formas jsonb;
begin
  u := app.exigir_admin(p_token);
  p_cfg := app.cfg() || coalesce(p_cfg, '{}'::jsonb);

  v_formas := coalesce((select jsonb_agg(distinct trim(x)) from jsonb_array_elements_text(
      case when jsonb_typeof(p_cfg->'delta_formas') = 'array' then p_cfg->'delta_formas' else '[]'::jsonb end) x
      where trim(x) <> ''), '[]'::jsonb);
  if jsonb_array_length(v_formas) = 0 then raise exception 'Escolha pelo menos uma forma de pagamento para a guelta'; end if;

  foreach t in array array['agradecimento','oferta','chopp','cashback'] loop
    l := l || jsonb_build_object(t, jsonb_build_object(
      'ativo', coalesce((p_cfg->'lembretes'->t->>'ativo')::boolean, true),
      'dias', app.cfg_num(p_cfg->'lembretes'->t, 'dias', 1, 365, 'Dias do lembrete')::int));
  end loop;

  if jsonb_typeof(p_cfg->'mensagens') = 'object' then
    for k, txt in select key, value from jsonb_each_text(p_cfg->'mensagens') loop
      if k not in ('cupom','agradecimento','oferta','chopp','cashback','aniversario','aniversario_atrasado') then continue; end if;
      txt := trim(coalesce(txt, ''));
      if txt = '' then continue; end if;
      if length(txt) > 2000 then raise exception 'Mensagem muito longa (máximo 2000 caracteres)'; end if;
      m := m || jsonb_build_object(k, txt);
    end loop;
  end if;

  d := jsonb_build_object(
    'cashback_ativo', coalesce((p_cfg->>'cashback_ativo')::boolean, true),
    'cashback_pct', app.cfg_num(p_cfg, 'cashback_pct', 0, 100, 'Percentual de cashback'),
    'cashback_min_pago_pct', app.cfg_num(p_cfg, 'cashback_min_pago_pct', 0, 100, 'Pagamento mínimo'),
    'cashback_validade_dias', app.cfg_num(p_cfg, 'cashback_validade_dias', 0, 3650, 'Validade do cashback')::int,
    'delta_pct', app.cfg_num(p_cfg, 'delta_pct', 0, 100, 'Percentual da guelta'),
    'delta_formas', v_formas,
    'delta_fotos_dias', app.cfg_num(p_cfg, 'delta_fotos_dias', 0, 3650, 'Prazo das fotos')::int,
    'delta_prazo_dias', app.cfg_num(p_cfg, 'delta_prazo_dias', 1, 365, 'Prazo para solicitar a guelta')::int,
    'lembretes', l,
    'lembretes_atraso_max', app.cfg_num(p_cfg, 'lembretes_atraso_max', 1, 60, 'Prazo dos lembretes atrasados')::int,
    'aniversario_antecedencia', app.cfg_num(p_cfg, 'aniversario_antecedencia', 0, 60, 'Antecedência do aniversário')::int,
    'mensagens', m);

  insert into app.config (id, dados, atualizado_em, atualizado_por) values (1, d, now(), u.id)
  on conflict (id) do update set dados = excluded.dados, atualizado_em = now(), atualizado_por = u.id;
  return app.cfg();
end $$;

-- CASHBACK ------------------------------------------------------------
-- Consulta um cupom digitado na venda (só administrador registra vendas).
create or replace function public.consultar_cupom(p_token text, p_codigo text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; cb app.cashbacks; c app.clientes;
begin
  u := app.exigir_admin(p_token);
  select * into cb from app.cashbacks where codigo = app.norm_cupom(p_codigo);
  if not found then raise exception 'Cupom não encontrado. Confira o código.'; end if;
  select * into c from app.clientes where id = cb.cliente_id;
  return app.cupom_json(cb) || jsonb_build_object(
    'cliente', app.cliente_json(c) || jsonb_build_object('vendedor_nome', (select nome from app.usuarios where id = c.vendedor_id)),
    'cliente_cashback', app.cashback_cliente(c.id));
end $$;

create or replace function public.listar_cashback(p_token text, p_filtros jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v_sit text; v_busca text; v_dig text; v_hoje date := app.hoje(); v_ini date; v_admin boolean;
begin
  u := app.exigir_admin(p_token);  -- só a loja vê a lista
  v_admin := u.papel = 'admin';
  p_filtros := coalesce(p_filtros, '{}'::jsonb);
  v_sit := coalesce(nullif(p_filtros->>'situacao', ''), 'ativo');
  v_busca := nullif(trim(p_filtros->>'busca'), '');
  v_dig := app.digitos(v_busca);
  if v_dig is not null and length(v_dig) < 4 then v_dig := null; end if;
  v_ini := date_trunc('month', v_hoje)::date;
  return (
    with escopo as (
      select cb as linha, cb.id, cb.cliente_id, cb.codigo, cb.origem, cb.valor, cb.valor_abatido, cb.status,
             cb.expira_em, cb.criado_em, cb.usado_em, cb.enviado_em, cb.venda_origem_id,
             c.nome as cliente_nome, c.whatsapp as cliente_whatsapp, c.vendedor_id as cliente_vendedor_id,
             case when cb.status = 'ativo' and cb.expira_em < v_hoje then 'expirado' else cb.status end as situacao
        from app.cashbacks cb join app.clientes c on c.id = cb.cliente_id
       where v_admin or c.vendedor_id = u.id
          or exists (select 1 from app.vendas v where v.cliente_id = c.id and v.vendedor_id = u.id)
    )
    select jsonb_build_object(
      'resumo', (select jsonb_build_object(
          'ativo_valor', coalesce(sum(e.valor) filter (where e.situacao = 'ativo'), 0),
          'ativo_qtd', count(*) filter (where e.situacao = 'ativo'),
          'clientes_com_saldo', count(distinct e.cliente_id) filter (where e.situacao = 'ativo'),
          'vencendo_valor', coalesce(sum(e.valor) filter (where e.situacao = 'ativo' and e.expira_em <= v_hoje + 15), 0),
          'vencendo_qtd', count(*) filter (where e.situacao = 'ativo' and e.expira_em <= v_hoje + 15),
          'gerado_mes', coalesce(sum(e.valor) filter (where e.origem = 'venda' and e.status <> 'cancelado'
                                   and (e.criado_em at time zone 'America/Sao_Paulo')::date >= v_ini), 0),
          'usado_mes', coalesce(sum(e.valor_abatido) filter (where e.status = 'usado'
                                   and (e.usado_em at time zone 'America/Sao_Paulo')::date >= v_ini), 0),
          'nao_enviados', count(*) filter (where e.situacao = 'ativo' and e.enviado_em is null))
        from escopo e),
      'cupons', (select coalesce(jsonb_agg(s.j order by s.ordem1 nulls last, s.criado_em desc), '[]'::jsonb) from (
          select app.cupom_json(e.linha) || jsonb_build_object(
                   'cliente_nome', e.cliente_nome, 'cliente_whatsapp', e.cliente_whatsapp,
                   'vendedor_nome', coalesce(
                      (select x.nome from app.usuarios x where x.id = e.cliente_vendedor_id),
                      (select x.nome from app.vendas v join app.usuarios x on x.id = v.vendedor_id where v.id = e.venda_origem_id))) as j,
                 case when e.situacao = 'ativo' then coalesce(e.expira_em, '2999-12-31'::date) end as ordem1,
                 e.criado_em
            from escopo e
           where (v_sit = 'todos' or e.situacao = v_sit)
             and (v_busca is null or e.cliente_nome ilike '%' || v_busca || '%' or e.codigo = app.norm_cupom(v_busca)
                  or (v_dig is not null and e.cliente_whatsapp like '%' || v_dig || '%'))
           order by 2 nulls last, e.criado_em desc
           limit 500) s)
    )
  );
end $$;

create or replace function public.marcar_cupom_enviado(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v_cli uuid;
begin
  u := app.usuario_da_sessao(p_token);
  select cliente_id into v_cli from app.cashbacks where id = p_id;
  if not found or not app.pode_ver_cliente(u, v_cli) then raise exception 'Cupom não encontrado'; end if;
  update app.cashbacks set enviado_em = coalesce(enviado_em, now()) where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.cancelar_cupom(p_token text, p_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios;
begin
  u := app.exigir_admin(p_token);
  update app.cashbacks set status = 'cancelado', cancelado_em = now(),
         motivo = coalesce(nullif(trim(p_motivo), ''), 'Cancelado pelo administrador')
   where id = p_id and status = 'ativo';
  if not found then raise exception 'Só dá para cancelar cupom que ainda não foi usado'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- LEMBRETES PÓS-VENDA -------------------------------------------------
-- Cada venda com cliente gera lembretes em D+4, D+15, D+30 e D+45 (configurável).
-- Se o cliente comprar de novo antes do dia do lembrete, o ciclo recomeça pela compra nova.
create or replace function app.lembretes_calc(p_admin boolean, p_usuario uuid, p_de date, p_ate date)
returns table (tipo text, dias int, venda_id uuid, venda_numero bigint, venda_data date, devido date, total numeric,
               cliente_id uuid, cliente_nome text, cliente_whatsapp text, vendedor_id uuid, vendedor_nome text,
               feito text, feito_em timestamptz)
language sql stable as $$
  with l as (select app.cfg()->'lembretes' as l),
  tipos as (
    select t.tipo, (l.l->t.tipo->>'dias')::int as dias
      from l, unnest(array['agradecimento','oferta','chopp','cashback']) as t(tipo)
     where coalesce((l.l->t.tipo->>'ativo')::boolean, true)
  )
  select t.tipo, t.dias, v.id, v.numero, v.data, v.data + t.dias, v.total,
         c.id, c.nome, c.whatsapp, v.vendedor_id, uv.nome, lf.acao, lf.feito_em
    from tipos t
    join app.vendas v on v.data between p_de - t.dias and p_ate - t.dias
    join app.clientes c on c.id = v.cliente_id
    join app.usuarios uv on uv.id = v.vendedor_id
    left join app.lembretes_feitos lf on lf.tipo = t.tipo and lf.venda_id = v.id
   where not v.cancelada
     and c.whatsapp is not null
     and (p_admin or v.vendedor_id = p_usuario)
     and not exists (
       select 1 from app.vendas v2
        where v2.cliente_id = v.cliente_id and not v2.cancelada and v2.id <> v.id
          and (v2.data > v.data or (v2.data = v.data and v2.criado_em > v.criado_em))
          and v2.data <= v.data + t.dias)
     and (t.tipo <> 'cashback' or exists (
       select 1 from app.cashbacks cb where cb.cliente_id = c.id and cb.status = 'ativo'
          and (cb.expira_em is null or cb.expira_em >= app.hoje())))
$$;

create or replace function public.listar_lembretes(p_token text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v_hoje date := app.hoje(); v_atraso int;
begin
  u := app.usuario_da_sessao(p_token);
  v_atraso := coalesce((app.cfg()->>'lembretes_atraso_max')::int, 10);
  return jsonb_build_object(
    'hoje', v_hoje,
    'itens', (select coalesce(jsonb_agg(jsonb_build_object(
        'tipo', l.tipo, 'dias', l.dias, 'venda_id', l.venda_id, 'venda_numero', l.venda_numero,
        'venda_data', l.venda_data, 'devido', l.devido, 'total', l.total,
        'cliente_id', l.cliente_id, 'cliente_nome', l.cliente_nome, 'cliente_whatsapp', l.cliente_whatsapp,
        'vendedor_id', l.vendedor_id, 'vendedor_nome', l.vendedor_nome, 'feito', l.feito, 'feito_em', l.feito_em,
        'produtos', (select coalesce(jsonb_agg(i.produto_nome order by i.ordem), '[]'::jsonb) from app.venda_itens i where i.venda_id = l.venda_id),
        'cashback', case when l.tipo = 'cashback' then app.cashback_cliente(l.cliente_id) end)
        order by l.devido, l.tipo, l.cliente_nome), '[]'::jsonb)
      from app.lembretes_calc(u.papel = 'admin', u.id, v_hoje - v_atraso, v_hoje + 7) l
      where l.feito is null or (l.feito_em at time zone 'America/Sao_Paulo')::date = v_hoje));
end $$;

create or replace function public.marcar_lembrete(p_token text, p_tipo text, p_venda_id uuid, p_acao text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v app.vendas;
begin
  u := app.usuario_da_sessao(p_token);
  if p_tipo not in ('agradecimento','oferta','chopp','cashback') then raise exception 'Lembrete inválido'; end if;
  select * into v from app.vendas where id = p_venda_id;
  if not found or (u.papel <> 'admin' and v.vendedor_id <> u.id) then raise exception 'Lembrete não encontrado'; end if;
  if p_acao = 'desfazer' then
    delete from app.lembretes_feitos where tipo = p_tipo and venda_id = p_venda_id;
  elsif p_acao in ('enviado','pulado') then
    insert into app.lembretes_feitos (tipo, venda_id, cliente_id, acao, feito_por)
    values (p_tipo, p_venda_id, v.cliente_id, p_acao, u.id)
    on conflict (tipo, venda_id) where venda_id is not null
    do update set acao = excluded.acao, feito_em = now(), feito_por = excluded.feito_por;
  else
    raise exception 'Ação inválida';
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ANIVERSÁRIOS --------------------------------------------------------
create or replace function app.aniversarios_calc(p_admin boolean, p_usuario uuid, p_de date, p_ate date)
returns table (cliente_id uuid, nome text, whatsapp text, nasc_dia int, nasc_mes int, nasc_ano int,
               data date, idade int, vendedor_id uuid, vendedor_nome text, feito text, feito_em timestamptz)
language sql stable as $$
  select c.id, c.nome, c.whatsapp, c.nasc_dia, c.nasc_mes, c.nasc_ano, o.data,
         case when c.nasc_ano is not null then extract(year from o.data)::int - c.nasc_ano end,
         coalesce(c.vendedor_id, uv.vid), coalesce(cv.nome, uv.vnome), lf.acao, lf.feito_em
    from app.clientes c
    cross join lateral (
      select app.aniv_data(c.nasc_dia, c.nasc_mes, y) as data
        from generate_series(extract(year from p_de)::int, extract(year from p_ate)::int) y) o
    left join app.usuarios cv on cv.id = c.vendedor_id
    left join lateral (
      select v.vendedor_id as vid, x.nome as vnome
        from app.vendas v join app.usuarios x on x.id = v.vendedor_id
       where v.cliente_id = c.id and not v.cancelada
       order by v.data desc, v.criado_em desc limit 1) uv on true
    left join app.lembretes_feitos lf
      on lf.tipo = 'aniversario' and lf.cliente_id = c.id and lf.ano = extract(year from o.data)::int
   where c.nasc_dia is not null
     and o.data between p_de and p_ate
     and (p_admin or c.vendedor_id = p_usuario
          or exists (select 1 from app.vendas v where v.cliente_id = c.id and v.vendedor_id = p_usuario))
$$;

create or replace function public.listar_aniversarios(p_token text, p_dias int) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v_hoje date := app.hoje(); v_dias int; v_admin boolean;
begin
  u := app.exigir_admin(p_token);  -- só a loja vê a lista
  v_admin := u.papel = 'admin';
  v_dias := least(greatest(coalesce(p_dias, 30), 0), 360);
  return jsonb_build_object(
    'hoje', v_hoje,
    'itens', (select coalesce(jsonb_agg(jsonb_build_object(
        'cliente_id', a.cliente_id, 'nome', a.nome, 'whatsapp', a.whatsapp,
        'nasc_dia', a.nasc_dia, 'nasc_mes', a.nasc_mes, 'nasc_ano', a.nasc_ano,
        'data', a.data, 'idade', a.idade, 'vendedor_id', a.vendedor_id, 'vendedor_nome', a.vendedor_nome,
        'feito', a.feito, 'feito_em', a.feito_em,
        'cashback', (select coalesce(sum(cb.valor), 0) from app.cashbacks cb where cb.cliente_id = a.cliente_id
                      and cb.status = 'ativo' and (cb.expira_em is null or cb.expira_em >= v_hoje)),
        'ultima_compra', (select max(v.data) from app.vendas v where v.cliente_id = a.cliente_id and not v.cancelada),
        'total_compras', (select coalesce(sum(v.total), 0) from app.vendas v where v.cliente_id = a.cliente_id and not v.cancelada))
        order by a.data, a.nome), '[]'::jsonb)
      from app.aniversarios_calc(v_admin, u.id, v_hoje - 3, v_hoje + v_dias) a
      where a.data >= v_hoje or a.feito is null),
    'sem_data', (select count(*) from app.clientes c where c.nasc_dia is null
                  and (v_admin or c.vendedor_id = u.id
                       or exists (select 1 from app.vendas v where v.cliente_id = c.id and v.vendedor_id = u.id))));
end $$;

create or replace function public.marcar_aniversario(p_token text, p_cliente_id uuid, p_ano int, p_acao text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios;
begin
  u := app.usuario_da_sessao(p_token);
  if not exists (select 1 from app.clientes where id = p_cliente_id) or not app.pode_ver_cliente(u, p_cliente_id) then
    raise exception 'Cliente não encontrado';
  end if;
  if p_ano is null or p_ano < 2000 or p_ano > 2100 then raise exception 'Ano inválido'; end if;
  if p_acao = 'desfazer' then
    delete from app.lembretes_feitos where tipo = 'aniversario' and cliente_id = p_cliente_id and ano = p_ano;
  elsif p_acao in ('enviado','pulado') then
    insert into app.lembretes_feitos (tipo, cliente_id, ano, acao, feito_por)
    values ('aniversario', p_cliente_id, p_ano, p_acao, u.id)
    on conflict (cliente_id, ano) where tipo = 'aniversario'
    do update set acao = excluded.acao, feito_em = now(), feito_por = excluded.feito_por;
  else
    raise exception 'Ação inválida';
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- CONTADORES (bolinhas vermelhas do menu) ------------------------------
create or replace function public.contadores(p_token text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v_hoje date := app.hoje(); v_admin boolean; v_atraso int;
begin
  u := app.usuario_da_sessao(p_token);
  v_admin := u.papel = 'admin';
  v_atraso := coalesce((app.cfg()->>'lembretes_atraso_max')::int, 10);
  return jsonb_build_object(
    'lembretes', (select count(*) from app.lembretes_calc(v_admin, u.id, v_hoje - v_atraso, v_hoje) where feito is null),
    'aniversarios', case when v_admin then (select count(*) from app.aniversarios_calc(true, u.id, v_hoje - 3, v_hoje) where feito is null) else 0 end,
    'delta_pedidos', case when v_admin then (select count(*) from app.delta_solicitacoes where status = 'pendente') else 0 end,
    'delta_saldo', (select coalesce(sum(valor_delta), 0) from app.delta_lancamentos where vendedor_id = u.id and status = 'acumulando'),
    -- dias que faltam para pedir a guelta (null = nada acumulado ou já pediu)
    'delta_prazo', case when u.vende and not exists (select 1 from app.delta_solicitacoes where vendedor_id = u.id and status = 'pendente') then
                     (select min((l.criado_em at time zone 'America/Sao_Paulo')::date) + coalesce((app.cfg()->>'delta_prazo_dias')::int, 21) - v_hoje
                        from app.delta_lancamentos l where l.vendedor_id = u.id and l.status = 'acumulando') end,
    -- vendas no Pix que podem entrar na guelta e saem da lista (60 dias) em até 7 dias
    'delta_vencendo', case when u.vende then
                     (select count(*) from app.vendas v
                       where v.vendedor_id = u.id and not v.cancelada and v.total > 0 and v.desconto = 0 and v.cashback_usado = 0
                         and v.forma_pagamento in (select jsonb_array_elements_text(app.cfg()->'delta_formas'))
                         and v.data between v_hoje - 60 and v_hoje - 53
                         and not app.venda_abaixo_tabela(v.id)
                         and not exists (select 1 from app.delta_lancamentos l where l.venda_id = v.id and l.status <> 'recusado'))
                     else 0 end);
end $$;

-- DELTA ---------------------------------------------------------------
create or replace function app.delta_lanc_json(l app.delta_lancamentos) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', l.id, 'numero', l.numero, 'vendedor_id', l.vendedor_id, 'venda_id', l.venda_id,
    'venda_numero', v.numero, 'venda_criada_em', v.criado_em, 'forma_pagamento', v.forma_pagamento,
    'data_venda', l.data_venda, 'cliente_nome', l.cliente_nome, 'valor_venda', l.valor_venda, 'pct', l.pct,
    'valor_delta', l.valor_delta, 'obs', l.obs, 'status', l.status, 'solicitacao_id', l.solicitacao_id,
    'motivo_recusa', l.motivo_recusa, 'criado_em', l.criado_em, 'fotos_apagadas_em', l.fotos_apagadas_em,
    -- dia em que as fotos serão apagadas (só depois de pago/recusado)
    'fotos_apagar_em', case when l.status in ('pago','recusado') and l.fotos_apagadas_em is null
                            then ((coalesce((select s.decidido_em from app.delta_solicitacoes s where s.id = l.solicitacao_id), l.criado_em)
                                   at time zone 'America/Sao_Paulo')::date + coalesce((app.cfg()->>'delta_fotos_dias')::int, 20)) end,
    'arquivos', (select coalesce(jsonb_agg(jsonb_build_object('tipo', a.tipo, 'mime', a.mime, 'tamanho', a.tamanho) order by a.tipo), '[]'::jsonb)
                   from app.delta_arquivos a where a.lancamento_id = l.id))
  from (select 1) um left join app.vendas v on v.id = l.venda_id
$$;

create or replace function app.delta_sol_json(s app.delta_solicitacoes, p_detalhe boolean) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', s.id, 'numero', s.numero, 'vendedor_id', s.vendedor_id,
    'vendedor_nome', (select nome from app.usuarios where id = s.vendedor_id),
    'status', s.status, 'valor_solicitado', s.valor_solicitado, 'valor_pago', s.valor_pago, 'qtd', s.qtd,
    'periodo_de', s.periodo_de, 'periodo_ate', s.periodo_ate, 'obs_vendedor', s.obs_vendedor, 'obs_admin', s.obs_admin,
    'criado_em', s.criado_em, 'decidido_em', s.decidido_em,
    'decidido_por_nome', (select nome from app.usuarios where id = s.decidido_por),
    'lancamentos', case when p_detalhe then (
        select coalesce(jsonb_agg(app.delta_lanc_json(l) order by l.data_venda, l.criado_em), '[]'::jsonb)
          from app.delta_lancamentos l where l.solicitacao_id = s.id) end)
$$;

-- Apaga as fotos de deltas já pagos/recusados depois do prazo configurado.
create or replace function app.delta_limpar_fotos() returns void
language plpgsql as $$
declare v_dias int := coalesce((app.cfg()->>'delta_fotos_dias')::int, 20);
begin
  with alvo as (
    update app.delta_lancamentos l set fotos_apagadas_em = now()
      from (select l2.id from app.delta_lancamentos l2
              left join app.delta_solicitacoes s on s.id = l2.solicitacao_id
             where l2.status in ('pago','recusado') and l2.fotos_apagadas_em is null
               and coalesce(s.decidido_em, l2.criado_em) < now() - make_interval(days => v_dias)) x
     where l.id = x.id
    returning l.id)
  delete from app.delta_arquivos a using alvo where a.lancamento_id = alvo.id;
end $$;

create or replace function public.delta_painel(p_token text, p_vendedor_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; vd app.usuarios; cfg jsonb := app.cfg(); v_formas text[]; v_hoje date := app.hoje();
begin
  u := app.usuario_da_sessao(p_token);
  if u.papel = 'admin' then
    select * into vd from app.usuarios where id = coalesce(p_vendedor_id, u.id);
  else
    vd := u;
  end if;
  if vd.id is null then raise exception 'Vendedor não encontrado'; end if;
  v_formas := array(select jsonb_array_elements_text(cfg->'delta_formas'));
  perform app.delta_limpar_fotos();
  return jsonb_build_object(
    'vendedor', jsonb_build_object('id', vd.id, 'nome', vd.nome, 'vende', vd.vende),
    'pct', (cfg->>'delta_pct')::numeric,
    'formas', cfg->'delta_formas',
    'saldo', (select jsonb_build_object('valor', coalesce(sum(l.valor_delta), 0), 'vendas', coalesce(sum(l.valor_venda), 0),
                       'qtd', count(*), 'desde', min(l.data_venda), 'ate', max(l.data_venda))
                from app.delta_lancamentos l where l.vendedor_id = vd.id and l.status = 'acumulando'),
    'lancamentos', (select coalesce(jsonb_agg(app.delta_lanc_json(l) order by l.data_venda desc, l.criado_em desc), '[]'::jsonb)
                      from app.delta_lancamentos l where l.vendedor_id = vd.id and l.status = 'acumulando'),
    'recusados', (select coalesce(jsonb_agg(app.delta_lanc_json(l) order by l.criado_em desc), '[]'::jsonb)
                    from app.delta_lancamentos l
                    left join app.delta_solicitacoes s on s.id = l.solicitacao_id
                   where l.vendedor_id = vd.id and l.status = 'recusado'
                     and coalesce(s.decidido_em, l.criado_em) > now() - interval '30 days'),
    'pendente', (select app.delta_sol_json(s, true) from app.delta_solicitacoes s
                  where s.vendedor_id = vd.id and s.status = 'pendente' order by s.criado_em desc limit 1),
    'historico', (select coalesce(jsonb_agg(app.delta_sol_json(s, false) order by s.criado_em desc), '[]'::jsonb) from (
                    select * from app.delta_solicitacoes s where s.vendedor_id = vd.id and s.status <> 'pendente'
                     order by s.criado_em desc limit 24) s),
    -- prazo para pedir a guelta: conta do primeiro lançamento acumulado
    'prazo', (select jsonb_build_object('desde', d, 'limite', d + p, 'dias', d + p - v_hoje, 'prazo_dias', p)
                from (select min((l.criado_em at time zone 'America/Sao_Paulo')::date) as d,
                             coalesce((cfg->>'delta_prazo_dias')::int, 21) as p
                        from app.delta_lancamentos l where l.vendedor_id = vd.id and l.status = 'acumulando') x
               where d is not null),
    'janela_dias', 60,
    'fotos_dias', coalesce((cfg->>'delta_fotos_dias')::int, 20),
    'pago_ano', (select coalesce(sum(s.valor_pago), 0) from app.delta_solicitacoes s
                  where s.vendedor_id = vd.id and s.status = 'pago'
                    and extract(year from s.decidido_em at time zone 'America/Sao_Paulo') = extract(year from v_hoje)),
    'elegiveis', (select coalesce(jsonb_agg(jsonb_build_object(
                     'id', v.id, 'numero', v.numero, 'data', v.data, 'criado_em', v.criado_em, 'total', v.total,
                     'forma_pagamento', v.forma_pagamento, 'cliente_nome', coalesce(c.nome, v.cliente_nome),
                     'resumo', (select string_agg(i.quantidade || 'x ' || i.produto_nome, ', ' order by i.ordem)
                                  from app.venda_itens i where i.venda_id = v.id))
                     order by v.data desc, v.numero desc), '[]'::jsonb)
                    from app.vendas v left join app.clientes c on c.id = v.cliente_id
                   where v.vendedor_id = vd.id and not v.cancelada and v.data >= v_hoje - 60
                     and v.forma_pagamento = any (v_formas) and v.desconto = 0 and v.cashback_usado = 0 and v.total > 0
                     and not app.venda_abaixo_tabela(v.id)
                     and not exists (select 1 from app.delta_lancamentos l where l.venda_id = v.id and l.status <> 'recusado'))
  );
end $$;

create or replace function app.delta_arquivo_ler(a jsonb, rotulo text, out mime text, out nome text, out dados bytea)
language plpgsql as $$
declare b64 text;
begin
  if a is null or jsonb_typeof(a) <> 'object' then raise exception 'Anexe a foto %', rotulo; end if;
  mime := lower(coalesce(a->>'mime', ''));
  if mime not in ('image/jpeg','image/png','image/webp','application/pdf') then
    raise exception 'A foto % precisa ser imagem (JPG/PNG) ou PDF', rotulo;
  end if;
  nome := left(nullif(trim(a->>'nome'), ''), 120);
  b64 := regexp_replace(coalesce(a->>'base64', ''), '^data:[^,]*,', '');
  begin
    dados := decode(b64, 'base64');
  exception when others then
    raise exception 'Não foi possível ler a foto %', rotulo;
  end;
  if dados is null or length(dados) < 100 then raise exception 'Anexe a foto %', rotulo; end if;
  if length(dados) > 4 * 1024 * 1024 then raise exception 'A foto % é grande demais (máximo 4 MB)', rotulo; end if;
end $$;

create or replace function public.delta_salvar(p_token text, p_dados jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; vd app.usuarios; v app.vendas; cfg jsonb := app.cfg(); v_formas text[];
        v_valor numeric; v_data date; v_cli text; v_pct numeric; l app.delta_lancamentos; a1 record; a2 record;
begin
  u := app.usuario_da_sessao(p_token);
  if u.papel = 'admin' and nullif(p_dados->>'vendedor_id', '') is not null then
    select * into vd from app.usuarios where id = (p_dados->>'vendedor_id')::uuid and vende;
    if not found then raise exception 'Vendedor inválido'; end if;
  else
    vd := u;
    if not vd.vende then raise exception 'Apenas vendedores acumulam guelta'; end if;
  end if;
  v_formas := array(select jsonb_array_elements_text(cfg->'delta_formas'));
  v_pct := (cfg->>'delta_pct')::numeric;

  if nullif(p_dados->>'venda_id', '') is not null then
    select * into v from app.vendas where id = (p_dados->>'venda_id')::uuid for update;
    if not found or v.vendedor_id <> vd.id then raise exception 'Venda não encontrada para este vendedor'; end if;
    if v.cancelada then raise exception 'Esta venda foi cancelada'; end if;
    if not (v.forma_pagamento = any (v_formas)) then
      raise exception 'Só entram na guelta vendas pagas em %', array_to_string(v_formas, ', ');
    end if;
    if v.desconto > 0 or v.cashback_usado > 0 then raise exception 'Venda com desconto ou cashback não entra na guelta'; end if;
    if app.venda_abaixo_tabela(v.id) then
      raise exception 'Venda com peça abaixo do preço de tabela não entra na guelta (guelta é só no preço cheio)';
    end if;
    if exists (select 1 from app.delta_lancamentos where venda_id = v.id and status <> 'recusado') then
      raise exception 'Esta venda já está na guelta';
    end if;
    v_valor := v.total; v_data := v.data;
    v_cli := coalesce((select nome from app.clientes where id = v.cliente_id), v.cliente_nome);
  else
    begin
      v_valor := round(nullif(p_dados->>'valor_venda', '')::numeric, 2);
      v_data := nullif(p_dados->>'data_venda', '')::date;
    exception when others then
      raise exception 'Valor ou data inválidos';
    end;
    if v_valor is null or v_valor <= 0 or v_valor > 1000000 then raise exception 'Informe o valor da venda'; end if;
    if v_data is null or v_data > app.hoje() or v_data < app.hoje() - 365 then raise exception 'Informe a data da venda'; end if;
    v_cli := left(nullif(trim(p_dados->>'cliente_nome'), ''), 80);
  end if;

  select * into a1 from app.delta_arquivo_ler(p_dados->'comprovante', 'do comprovante');
  select * into a2 from app.delta_arquivo_ler(p_dados->'boleta', 'da boleta');

  insert into app.delta_lancamentos (vendedor_id, venda_id, data_venda, cliente_nome, valor_venda, pct, valor_delta, obs, criado_por)
  values (vd.id, v.id, v_data, v_cli, v_valor, v_pct, round(v_valor * v_pct / 100, 2),
          left(nullif(trim(p_dados->>'obs'), ''), 300), u.id)
  returning * into l;
  insert into app.delta_arquivos (lancamento_id, tipo, mime, nome, tamanho, dados)
  values (l.id, 'comprovante', a1.mime, a1.nome, length(a1.dados), a1.dados),
         (l.id, 'boleta', a2.mime, a2.nome, length(a2.dados), a2.dados);
  return app.delta_lanc_json(l);
end $$;

create or replace function public.delta_excluir(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios;
begin
  u := app.usuario_da_sessao(p_token);
  delete from app.delta_lancamentos where id = p_id and status = 'acumulando' and (u.papel = 'admin' or vendedor_id = u.id);
  if not found then raise exception 'Só dá para apagar lançamento que ainda não foi solicitado'; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.delta_arquivo(p_token text, p_lancamento_id uuid, p_tipo text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; a app.delta_arquivos; v_vend uuid;
begin
  u := app.usuario_da_sessao(p_token);
  select vendedor_id into v_vend from app.delta_lancamentos where id = p_lancamento_id;
  if not found or (u.papel <> 'admin' and v_vend <> u.id) then raise exception 'Arquivo não encontrado'; end if;
  select * into a from app.delta_arquivos where lancamento_id = p_lancamento_id and tipo = p_tipo;
  if not found then raise exception 'Este arquivo não está mais disponível'; end if;
  return jsonb_build_object('mime', a.mime, 'nome', a.nome, 'base64', translate(encode(a.dados, 'base64'), E'\n\r', ''));
end $$;

create or replace function public.delta_solicitar(p_token text, p_obs text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; s app.delta_solicitacoes; v_qtd int; v_valor numeric; v_de date; v_ate date;
begin
  u := app.usuario_da_sessao(p_token);
  if not u.vende then raise exception 'Apenas vendedores solicitam guelta'; end if;
  perform 1 from app.usuarios where id = u.id for update;   -- evita pedido duplicado por clique duplo
  if exists (select 1 from app.delta_solicitacoes where vendedor_id = u.id and status = 'pendente') then
    raise exception 'Você já tem uma solicitação aguardando aprovação';
  end if;
  select count(*), coalesce(sum(valor_delta), 0), min(data_venda), max(data_venda)
    into v_qtd, v_valor, v_de, v_ate
    from app.delta_lancamentos where vendedor_id = u.id and status = 'acumulando';
  if v_qtd = 0 then raise exception 'Nenhuma guelta acumulada para solicitar'; end if;
  insert into app.delta_solicitacoes (vendedor_id, valor_solicitado, qtd, periodo_de, periodo_ate, obs_vendedor)
  values (u.id, v_valor, v_qtd, v_de, v_ate, left(nullif(trim(p_obs), ''), 300))
  returning * into s;
  update app.delta_lancamentos set status = 'solicitado', solicitacao_id = s.id
   where vendedor_id = u.id and status = 'acumulando';
  return app.delta_sol_json(s, false);
end $$;

create or replace function public.delta_cancelar_solicitacao(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios;
begin
  u := app.usuario_da_sessao(p_token);
  update app.delta_solicitacoes set status = 'cancelado', decidido_em = now(), decidido_por = u.id
   where id = p_id and status = 'pendente' and (vendedor_id = u.id or u.papel = 'admin');
  if not found then raise exception 'Solicitação não encontrada ou já decidida'; end if;
  update app.delta_lancamentos set status = 'acumulando', solicitacao_id = null
   where solicitacao_id = p_id and status = 'solicitado';
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.delta_solicitacao(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; s app.delta_solicitacoes;
begin
  u := app.usuario_da_sessao(p_token);
  select * into s from app.delta_solicitacoes where id = p_id;
  if not found or (u.papel <> 'admin' and s.vendedor_id <> u.id) then raise exception 'Solicitação não encontrada'; end if;
  return app.delta_sol_json(s, true);
end $$;

create or replace function public.delta_admin(p_token text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; cfg jsonb := app.cfg(); v_hoje date := app.hoje();
begin
  u := app.exigir_admin(p_token);
  perform app.delta_limpar_fotos();
  return jsonb_build_object(
    'pct', (cfg->>'delta_pct')::numeric,
    'formas', cfg->'delta_formas',
    'vendedores', (select coalesce(jsonb_agg(x order by x.pendente is null, x.nome), '[]'::jsonb) from (
        select uv.id, uv.nome, uv.ativo,
               (select coalesce(sum(l.valor_delta), 0) from app.delta_lancamentos l where l.vendedor_id = uv.id and l.status = 'acumulando') as acumulado,
               (select count(*) from app.delta_lancamentos l where l.vendedor_id = uv.id and l.status = 'acumulando') as qtd,
               (select app.delta_sol_json(s, false) from app.delta_solicitacoes s
                 where s.vendedor_id = uv.id and s.status = 'pendente' order by s.criado_em desc limit 1) as pendente,
               (select coalesce(sum(s.valor_pago), 0) from app.delta_solicitacoes s where s.vendedor_id = uv.id and s.status = 'pago'
                  and date_trunc('month', s.decidido_em at time zone 'America/Sao_Paulo') = date_trunc('month', v_hoje::timestamp)) as pago_mes,
               (select coalesce(sum(s.valor_pago), 0) from app.delta_solicitacoes s where s.vendedor_id = uv.id and s.status = 'pago'
                  and extract(year from s.decidido_em at time zone 'America/Sao_Paulo') = extract(year from v_hoje)) as pago_ano
          from app.usuarios uv
         where uv.vende and (uv.ativo or exists (select 1 from app.delta_lancamentos l where l.vendedor_id = uv.id and l.status in ('acumulando','solicitado')))
      ) x),
    'pendentes', (select coalesce(jsonb_agg(app.delta_sol_json(s, false) order by s.criado_em), '[]'::jsonb)
                    from app.delta_solicitacoes s where s.status = 'pendente'),
    'historico', (select coalesce(jsonb_agg(app.delta_sol_json(s, false) order by s.decidido_em desc), '[]'::jsonb) from (
                    select * from app.delta_solicitacoes s where s.status in ('pago','recusado')
                     order by s.decidido_em desc limit 40) s)
  );
end $$;

create or replace function public.delta_decidir(p_token text, p_id uuid, p_aprovar boolean, p_recusar jsonb, p_obs text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; s app.delta_solicitacoes; r jsonb; n int; v_pago numeric;
begin
  u := app.exigir_admin(p_token);
  select * into s from app.delta_solicitacoes where id = p_id for update;
  if not found then raise exception 'Solicitação não encontrada'; end if;
  if s.status <> 'pendente' then raise exception 'Esta solicitação já foi decidida'; end if;
  if p_aprovar then
    if jsonb_typeof(p_recusar) = 'array' then
      for r in select * from jsonb_array_elements(p_recusar) loop
        update app.delta_lancamentos
           set status = 'recusado', motivo_recusa = coalesce(nullif(trim(r->>'motivo'), ''), 'Recusado pelo administrador')
         where id = (r->>'id')::uuid and solicitacao_id = p_id and status = 'solicitado';
      end loop;
    end if;
    update app.delta_lancamentos set status = 'pago' where solicitacao_id = p_id and status = 'solicitado';
    get diagnostics n = row_count;
    if n = 0 then raise exception 'Nenhum lançamento para pagar. Se nada está certo, use “Recusar solicitação”.'; end if;
    select coalesce(sum(valor_delta), 0) into v_pago from app.delta_lancamentos where solicitacao_id = p_id and status = 'pago';
    update app.delta_solicitacoes set status = 'pago', valor_pago = v_pago, decidido_em = now(), decidido_por = u.id,
           obs_admin = left(nullif(trim(p_obs), ''), 300)
     where id = p_id returning * into s;
  else
    update app.delta_lancamentos set status = 'acumulando', solicitacao_id = null
     where solicitacao_id = p_id and status = 'solicitado';
    update app.delta_solicitacoes set status = 'recusado', valor_pago = 0, decidido_em = now(), decidido_por = u.id,
           obs_admin = left(nullif(trim(p_obs), ''), 300)
     where id = p_id returning * into s;
  end if;
  perform app.delta_limpar_fotos();
  return app.delta_sol_json(s, true);
end $$;

-- =====================================================================
-- TROCAS (v3): o que entrou, o que saiu e como a diferença foi acertada
-- =====================================================================
create or replace function app.troca_json(t app.trocas) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', t.id, 'numero', t.numero, 'data', t.data, 'criado_em', t.criado_em,
    'vendedor_id', t.vendedor_id, 'vendedor_nome', (select nome from app.usuarios where id = t.vendedor_id),
    'cliente_id', t.cliente_id,
    'cliente_nome', coalesce((select nome from app.clientes where id = t.cliente_id), t.cliente_nome),
    'cliente_whatsapp', (select whatsapp from app.clientes where id = t.cliente_id),
    'venda_id', t.venda_id, 'venda_numero', (select numero from app.vendas where id = t.venda_id),
    'venda_diferenca_id', t.venda_diferenca_id,
    'venda_diferenca_numero', (select numero from app.vendas where id = t.venda_diferenca_id),
    'motivo', t.motivo, 'valor_entrou', t.valor_entrou, 'valor_saiu', t.valor_saiu, 'diferenca', t.diferenca,
    'forma', t.forma, 'parcelas', t.parcelas, 'observacoes', t.observacoes,
    'cancelada', t.cancelada, 'motivo_cancelamento', t.motivo_cancelamento,
    'itens', (select coalesce(jsonb_agg(jsonb_build_object('tipo', i.tipo, 'produto_nome', i.produto_nome, 'tamanho', i.tamanho,
                'quantidade', i.quantidade, 'valor_unit', i.valor_unit) order by i.tipo, i.ordem), '[]'::jsonb)
                from app.troca_itens i where i.troca_id = t.id))
$$;

-- A diferença que o cliente pagou na troca entra como venda do vendedor (conta na meta e no ranking).
-- Cortesia (sem cobrança) e devolução para o cliente não geram venda.
create or replace function app.venda_da_troca(p_troca uuid, p_criado_por uuid) returns uuid
language plpgsql as $$
declare t app.trocas; v_id uuid; v_num bigint;
begin
  select * into t from app.trocas where id = p_troca for update;
  if not found or t.cancelada or t.venda_diferenca_id is not null or t.diferenca <= 0
     or coalesce(t.forma, '') ilike 'sem cobran%' then
    return t.venda_diferenca_id;
  end if;
  insert into app.vendas (data, vendedor_id, cliente_id, cliente_nome, subtotal, desconto, cashback_usado, total,
                          forma_pagamento, parcelas, observacoes, criado_por)
  values (t.data, t.vendedor_id, t.cliente_id, t.cliente_nome, t.diferenca, 0, 0, t.diferenca,
          coalesce(t.forma, 'Outro'), t.parcelas, 'Diferença paga na troca #' || t.numero, p_criado_por)
  returning id, numero into v_id, v_num;
  insert into app.venda_itens (venda_id, produto_nome, quantidade, valor_unit, ordem)
  values (v_id, 'Diferença da troca #' || t.numero, 1, t.diferenca, 1);
  update app.trocas set venda_diferenca_id = v_id where id = t.id;
  return v_id;
end $$;

create or replace function public.registrar_troca(p_token text, p_troca jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare
  u app.usuarios; v_vend app.usuarios; v_cli app.clientes; v_venda app.vendas; t app.trocas; c jsonb;
  v_data date; v_tipo text; v_item jsonb; v_qtd int; v_val numeric; v_ord int := 0;
  v_prod_id uuid; v_prod_nome text; v_entrou numeric := 0; v_saiu numeric := 0; v_n_entrou int := 0;
  v_dif numeric; v_forma text; v_parc int; v_cli_nome text;
begin
  u := app.exigir_admin(p_token);

  select * into v_vend from app.usuarios
   where id = nullif(p_troca->>'vendedor_id', '')::uuid and vende and ativo;
  if not found then raise exception 'Selecione o vendedor que atendeu a troca'; end if;

  v_data := coalesce(nullif(p_troca->>'data', '')::date, app.hoje());
  if v_data > app.hoje() then raise exception 'A data da troca não pode ser no futuro'; end if;

  foreach v_tipo in array array['entrou', 'saiu'] loop
    if jsonb_typeof(p_troca->v_tipo) is not distinct from 'array' then
      for v_item in select * from jsonb_array_elements(p_troca->v_tipo) loop
        v_qtd := coalesce(nullif(v_item->>'quantidade', '')::int, 1);
        v_val := nullif(v_item->>'valor_unit', '')::numeric;
        if v_qtd < 1 or v_qtd > 999 then raise exception 'Quantidade inválida'; end if;
        if v_val is null or v_val < 0 then raise exception 'Informe o valor de cada peça da troca'; end if;
        if nullif(trim(v_item->>'produto_nome'), '') is null and nullif(v_item->>'produto_id', '') is null then
          raise exception 'Escolha o produto de cada peça da troca';
        end if;
        if v_tipo = 'entrou' then v_entrou := v_entrou + v_qtd * round(v_val, 2); v_n_entrou := v_n_entrou + 1;
        else v_saiu := v_saiu + v_qtd * round(v_val, 2); end if;
      end loop;
    end if;
  end loop;
  if v_n_entrou = 0 then raise exception 'Informe a peça que o cliente devolveu'; end if;

  v_dif := v_saiu - v_entrou;
  v_forma := nullif(trim(p_troca->>'forma'), '');
  if v_dif <> 0 and v_forma is null then
    raise exception '%', case when v_dif > 0 then 'Informe como o cliente pagou a diferença'
                              else 'Informe como a diferença foi devolvida ao cliente' end;
  end if;
  if v_dif = 0 then v_forma := null; end if;
  v_parc := case when v_dif > 0 then nullif(p_troca->>'parcelas', '')::int end;
  if v_parc is not null and (v_parc < 1 or v_parc > 24) then raise exception 'Número de parcelas inválido'; end if;

  -- Venda de origem (opcional)
  if nullif(p_troca->>'venda_id', '') is not null then
    select * into v_venda from app.vendas where id = (p_troca->>'venda_id')::uuid;
    if not found then raise exception 'Venda de origem não encontrada'; end if;
  end if;

  -- Cliente: cadastrado (id) ou só o nome
  c := p_troca->'cliente';
  if c is not null and jsonb_typeof(c) = 'object' and nullif(c->>'id', '') is not null then
    select * into v_cli from app.clientes where id = (c->>'id')::uuid;
    if not found then raise exception 'Cliente não encontrado'; end if;
  elsif v_venda.cliente_id is not null then
    select * into v_cli from app.clientes where id = v_venda.cliente_id;
  end if;
  v_cli_nome := coalesce(v_cli.nome, nullif(trim(c->>'nome'), ''), v_venda.cliente_nome);

  insert into app.trocas (data, vendedor_id, cliente_id, cliente_nome, venda_id, motivo, valor_entrou, valor_saiu,
                          diferenca, forma, parcelas, observacoes, criado_por)
  values (v_data, v_vend.id, v_cli.id, v_cli_nome, v_venda.id, nullif(trim(p_troca->>'motivo'), ''), v_entrou, v_saiu,
          v_dif, v_forma, v_parc, nullif(trim(p_troca->>'observacoes'), ''), u.id)
  returning * into t;

  foreach v_tipo in array array['entrou', 'saiu'] loop
    if jsonb_typeof(p_troca->v_tipo) is not distinct from 'array' then
      for v_item in select * from jsonb_array_elements(p_troca->v_tipo) loop
        v_prod_id := null; v_prod_nome := null;
        if nullif(v_item->>'produto_id', '') is not null then
          select id, nome into v_prod_id, v_prod_nome from app.produtos where id = (v_item->>'produto_id')::uuid;
        end if;
        v_prod_nome := coalesce(v_prod_nome, nullif(trim(v_item->>'produto_nome'), ''));
        v_ord := v_ord + 1;
        insert into app.troca_itens (troca_id, tipo, produto_id, produto_nome, tamanho, quantidade, valor_unit, ordem)
        values (t.id, v_tipo, v_prod_id, v_prod_nome, nullif(trim(v_item->>'tamanho'), ''),
                coalesce(nullif(v_item->>'quantidade', '')::int, 1), round((v_item->>'valor_unit')::numeric, 2), v_ord);
      end loop;
    end if;
  end loop;

  perform app.venda_da_troca(t.id, u.id);
  select * into t from app.trocas where id = t.id;
  return app.troca_json(t);
end $$;

create or replace function public.listar_trocas(p_token text, p_filtros jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; v_de date; v_ate date; v_cli uuid; v_busca text;
begin
  u := app.usuario_da_sessao(p_token);
  p_filtros := coalesce(p_filtros, '{}'::jsonb);
  v_de := coalesce(nullif(p_filtros->>'de', '')::date, date_trunc('month', app.hoje())::date);
  v_ate := coalesce(nullif(p_filtros->>'ate', '')::date, app.hoje());
  v_cli := nullif(p_filtros->>'cliente_id', '')::uuid;
  v_busca := nullif(trim(p_filtros->>'busca'), '');
  return (select coalesce(jsonb_agg(app.troca_json(t) order by t.data desc, t.numero desc), '[]'::jsonb)
            from app.trocas t
            left join app.clientes c on c.id = t.cliente_id
           where t.data between v_de and v_ate
             and (v_cli is null or t.cliente_id = v_cli)
             and (u.papel = 'admin' or t.vendedor_id = u.id or (t.cliente_id is not null and app.pode_ver_cliente(u, t.cliente_id)))
             and (v_busca is null
                  or coalesce(c.nome, t.cliente_nome, '') ilike '%' || v_busca || '%'
                  or t.numero::text = v_busca
                  or exists (select 1 from app.troca_itens i where i.troca_id = t.id and i.produto_nome ilike '%' || v_busca || '%')));
end $$;

create or replace function public.cancelar_troca(p_token text, p_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions, pg_temp as $$
declare u app.usuarios; t app.trocas;
begin
  u := app.exigir_admin(p_token);
  update app.trocas set cancelada = true, cancelada_em = now(), motivo_cancelamento = nullif(trim(p_motivo), '')
   where id = p_id and not cancelada returning * into t;
  if not found then raise exception 'Troca não encontrada ou já cancelada'; end if;
  -- a venda da diferença sai das metas junto com a troca
  if t.venda_diferenca_id is not null and exists (select 1 from app.vendas where id = t.venda_diferenca_id and not cancelada) then
    perform set_config('app.cancelando_troca', '1', true);
    perform public.cancelar_venda(p_token, t.venda_diferenca_id, 'Troca #' || t.numero || ' cancelada');
    perform set_config('app.cancelando_troca', '', true);
  end if;
  return app.troca_json(t);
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
      'salvar_usuario','salvar_produto',
      'obter_config','salvar_config','consultar_cupom','listar_cashback','marcar_cupom_enviado','cancelar_cupom',
      'listar_lembretes','marcar_lembrete','listar_aniversarios','marcar_aniversario','contadores',
      'delta_painel','delta_salvar','delta_excluir','delta_arquivo','delta_solicitar','delta_cancelar_solicitacao',
      'delta_solicitacao','delta_admin','delta_decidir',
      'registrar_troca','listar_trocas','cancelar_troca')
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

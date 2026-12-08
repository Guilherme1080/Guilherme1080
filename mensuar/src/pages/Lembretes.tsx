import { useMemo, useState } from 'react'
import { rpc } from '../lib/api'
import { ir, useApp, useDados, useToast } from '../lib/store'
import { dataBR, dataCurta, diaSemana, diffDias, dinheiro, horaBR, primeiroNome, quandoAniversario, relativo, textoNascimento } from '../lib/format'
import { assinatura, listaProdutos, montarMensagem, msgCashbackLembrete, ROTULO_MSG } from '../lib/mensagens'
import { linkWhatsApp } from '../lib/whatsapp'
import type { Aniversario, Lembrete, TipoLembrete } from '../lib/types'
import { Botao, Cabecalho, Carregando, Chips, Erro, LinkWhats, Segmentos, Selo, Vazio, cx } from '../components/ui'
import { EnviarMensagem } from '../components/Mensagem'
import { Icone } from '../components/Icone'

export const INFO_LEMBRETE: Record<TipoLembrete, { rotulo: string; icone: string; cor: string; objetivo: string }> = {
  agradecimento: { rotulo: 'Agradecimento', icone: 'coracao', cor: 'info', objetivo: 'Agradecer pela compra' },
  oferta: { rotulo: 'Oferta de peças', icone: 'presente', cor: 'ok', objetivo: 'Oferecer peças que combinam com a compra' },
  chopp: { rotulo: 'Convite: chopp', icone: 'chopp', cor: 'alerta', objetivo: 'Chamar para um chopp na loja' },
  cashback: { rotulo: 'Cashback', icone: 'cupom', cor: 'perigo', objetivo: 'Lembrar do cashback disponível' },
}

type Aba = 'pos' | 'aniv'

export function Lembretes({ aba: abaInicial = 'pos' }: { aba?: Aba }) {
  const { contadores, admin } = useApp()
  const [aba, setAba] = useState<Aba>(admin ? abaInicial : 'pos')
  const trocar = (a: Aba) => {
    setAba(a)
    ir(a === 'aniv' ? 'aniversarios' : 'lembretes')
  }
  return (
    <div className="pagina">
      <Cabecalho titulo={aba === 'aniv' ? 'Aniversários' : 'Lembretes'} sub="Mensagens prontas para manter o cliente perto da loja" />
      {admin && <Segmentos
        opcoes={[
          { v: 'pos', r: <>Pós-venda {contadores.lembretes > 0 && <b className="seg-badge">{contadores.lembretes}</b>}</> },
          { v: 'aniv', r: <>Aniversários {contadores.aniversarios > 0 && <b className="seg-badge">{contadores.aniversarios}</b>}</> },
        ]}
        valor={aba}
        onChange={trocar}
      />}
      {aba === 'pos' ? <PosVenda /> : <Aniversarios />}
    </div>
  )
}

// =====================================================================  PÓS-VENDA
function PosVenda() {
  const { admin, hoje, config, vendedores, recarregarContadores } = useApp()
  const [tipo, setTipo] = useState<'todos' | TipoLembrete>('todos')
  const [vend, setVend] = useState<string>('todos')
  const [verProximos, setVerProximos] = useState(false)
  const { dados, erro, carregando, recarregar, setDados } = useDados(
    () => rpc<{ hoje: string; itens: Lembrete[] }>('listar_lembretes'), [], { intervalo: 120000 },
  )

  const ativos = (Object.keys(INFO_LEMBRETE) as TipoLembrete[]).filter((t) => config.lembretes[t]?.ativo !== false)
  const itens = (dados?.itens || []).filter((l) => (tipo === 'todos' || l.tipo === tipo) && (vend === 'todos' || l.vendedor_id === vend))
  const h = dados?.hoje || hoje
  const grupos = [
    { id: 'atrasados', titulo: 'Atrasados', dica: 'Passaram do dia — ainda dá tempo de mandar', cor: 'perigo', itens: itens.filter((l) => !l.feito && l.devido < h) },
    { id: 'hoje', titulo: 'Para hoje', cor: 'alerta', itens: itens.filter((l) => !l.feito && l.devido === h) },
    { id: 'feitos', titulo: 'Feitos hoje', cor: 'ok', itens: itens.filter((l) => l.feito) },
    { id: 'proximos', titulo: 'Próximos dias', dica: 'Aparecem aqui para você se programar', cor: 'neutro', itens: itens.filter((l) => !l.feito && l.devido > h) },
  ]
  const pendentes = grupos[0].itens.length + grupos[1].itens.length

  async function marcar(l: Lembrete, acao: 'enviado' | 'pulado' | 'desfazer') {
    // atualiza na hora (o WhatsApp abre em outra aba) e confirma no banco
    setDados((d) => d && {
      ...d,
      itens: d.itens.map((x) => x.tipo === l.tipo && x.venda_id === l.venda_id
        ? { ...x, feito: acao === 'desfazer' ? null : acao, feito_em: acao === 'desfazer' ? null : new Date().toISOString() } : x),
    })
    try {
      await rpc('marcar_lembrete', { p_tipo: l.tipo, p_venda_id: l.venda_id, p_acao: acao })
    } finally {
      recarregar(true)
      recarregarContadores()
    }
  }

  return (
    <>
      <div className="resumo-lemb">
        <p className="muted mini">
          {ativos.length === 0
            ? 'Todos os lembretes estão desligados em Configurações.'
            : `Depois de cada venda: ${ativos.map((t) => `${INFO_LEMBRETE[t].rotulo.toLowerCase()} em ${config.lembretes[t].dias} dias`).join(', ')}.`}
          {' '}Se o cliente comprar de novo, o ciclo recomeça pela compra nova.
        </p>
      </div>
      <Chips
        opcoes={[{ v: 'todos' as const, r: 'Todos' }, ...ativos.map((t) => ({ v: t, r: <>{INFO_LEMBRETE[t].rotulo} <small className="muted">{config.lembretes[t].dias}d</small></> }))]}
        valor={tipo}
        onChange={setTipo}
      />
      {admin && vendedores.length > 1 && (
        <select className="sel-filtro" value={vend} onChange={(e) => setVend(e.target.value)} aria-label="Vendedor">
          <option value="todos">Todos os vendedores</option>
          {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
        </select>
      )}

      {carregando && !dados ? <Carregando /> : erro && !dados ? <Erro msg={erro} tentar={() => recarregar()} /> : itens.length === 0 ? (
        <Vazio icone="sino" titulo="Nenhum lembrete por enquanto"
          texto="Quando uma venda com cliente (e WhatsApp) completar os dias configurados, a mensagem aparece aqui pronta para enviar." />
      ) : (
        <>
          {pendentes === 0 && <div className="alerta alerta-ok"><Icone nome="check" /> <span>Tudo em dia! Nenhum lembrete pendente para hoje.</span></div>}
          {grupos.filter((g) => g.itens.length).map((g) => (
            <div key={g.id} className="grupo-aj">
              <h2 className={`grupo-tit grupo-${g.cor}`}>{g.titulo} <span>{g.itens.length}</span></h2>
              {g.id === 'proximos' && !verProximos ? (
                <Botao bloco variante="fantasma" icone="calendario" onClick={() => setVerProximos(true)}>Ver os próximos {g.itens.length}</Botao>
              ) : (
                <>
                  {g.dica && <p className="muted mini">{g.dica}</p>}
                  <div className="lista-cards">
                    {g.itens.map((l) => <CardLembrete key={l.tipo + l.venda_id} l={l} hoje={h} onMarcar={(a) => marcar(l, a)} />)}
                  </div>
                </>
              )}
            </div>
          ))}
        </>
      )}
    </>
  )
}

function textoLembrete(cfg: ReturnType<typeof useApp>['config'], l: Lembrete) {
  if (l.tipo === 'cashback' && l.cashback) {
    return msgCashbackLembrete(cfg, { cliente: l.cliente_nome, vendedor: l.vendedor_nome, codigos: l.cashback.codigos, valor: l.cashback.valor, expira: l.cashback.expira_em })
  }
  return montarMensagem(cfg, l.tipo, {
    nome: primeiroNome(l.cliente_nome), assinatura: assinatura(l.vendedor_nome), produtos: listaProdutos(l.produtos),
  })
}

function CardLembrete({ l, hoje, onMarcar }: { l: Lembrete; hoje: string; onMarcar: (a: 'enviado' | 'pulado' | 'desfazer') => Promise<void> }) {
  const { admin, config } = useApp()
  const toast = useToast()
  const info = INFO_LEMBRETE[l.tipo]
  const texto = useMemo(() => textoLembrete(config, l), [config, l])
  const atraso = diffDias(hoje, l.devido)
  const futuro = l.devido > hoje

  const acao = (a: 'enviado' | 'pulado' | 'desfazer', msg?: string) =>
    onMarcar(a).then(() => msg && toast(msg), (e) => toast((e as Error).message, 'erro'))

  return (
    <article className={cx('card lemb', l.feito && 'lemb-feito', !l.feito && atraso > 0 && 'lemb-atrasado')}>
      <header className="lemb-cab">
        <span className={`lemb-ic lemb-ic-${info.cor}`}><Icone nome={info.icone} tam={18} /></span>
        <div className="lemb-tit">
          <strong>{l.cliente_nome}</strong>
          <span className="muted mini">{info.rotulo} · {l.dias} dias após a compra</span>
        </div>
        {l.feito ? (
          <Selo cor={l.feito === 'enviado' ? 'ok' : 'muted'}>{l.feito === 'enviado' ? 'Enviado' : 'Pulado'}</Selo>
        ) : futuro ? (
          <Selo cor="neutro">{diaSemana(l.devido)} {dataCurta(l.devido)}</Selo>
        ) : atraso > 0 ? (
          <Selo cor="perigo">{atraso === 1 ? '1 dia atrasado' : `${atraso} dias atrasado`}</Selo>
        ) : (
          <Selo cor="alerta">Hoje</Selo>
        )}
      </header>
      <p className="muted mini lemb-venda">
        Compra #{l.venda_numero} em {dataBR(l.venda_data)} · {dinheiro(l.total)}
        {admin && <> · {l.vendedor_nome}</>}
        {l.produtos.length > 0 && <><br />{l.produtos.join(', ')}</>}
      </p>
      {l.tipo === 'cashback' && l.cashback && (
        <p className="lemb-cb"><Icone nome="cupom" tam={14} /> {dinheiro(l.cashback.valor)} em cashback · {l.cashback.codigos.join(', ')}
          {l.cashback.expira_em && <span className="muted"> · vence {relativo(l.cashback.expira_em, hoje)}</span>}</p>
      )}

      {l.feito ? (
        <div className="lemb-rod">
          <span className="muted mini"><Icone nome="check" tam={13} /> {l.feito === 'enviado' ? 'Mensagem enviada' : 'Pulado'} às {horaBR(l.feito_em)}</span>
          <Botao tam="p" variante="fantasma" icone="desfazer" onClick={() => acao('desfazer')}>Desfazer</Botao>
          {l.feito === 'enviado' && <LinkWhats href={linkWhatsApp(l.cliente_whatsapp, texto)} tam="p">Abrir de novo</LinkWhats>}
        </div>
      ) : (
        <>
          <EnviarMensagem fone={l.cliente_whatsapp} texto={texto} titulo={`${info.rotulo} · ${primeiroNome(l.cliente_nome)}`}
            rotulo={futuro ? 'Enviar antes' : 'Enviar no WhatsApp'} onEnviado={() => acao('enviado', 'Marcado como enviado')} />
          <div className="lemb-rod">
            <Botao tam="p" variante="fantasma" icone="pular" onClick={() => acao('pulado', 'Lembrete pulado')}>Pular</Botao>
            <Botao tam="p" variante="fantasma" icone="check" onClick={() => acao('enviado', 'Marcado como enviado')}>Já mandei</Botao>
            <a className="link mini" href={`#/clientes/${l.cliente_id}`}>Ver cliente</a>
          </div>
        </>
      )}
    </article>
  )
}

// =====================================================================  ANIVERSÁRIOS
function Aniversarios() {
  const { admin, hoje, config, recarregarContadores } = useApp()
  const [dias, setDias] = useState<'7' | '30' | '90' | '365'>('30')
  const { dados, erro, carregando, recarregar, setDados } = useDados(
    () => rpc<{ hoje: string; itens: Aniversario[]; sem_data: number }>('listar_aniversarios', { p_dias: +dias }), [dias], { intervalo: 300000 },
  )
  const h = dados?.hoje || hoje
  const itens = dados?.itens || []
  const antecedencia = config.aniversario_antecedencia
  const grupos = [
    { id: 'hoje', titulo: 'Hoje 🎉', cor: 'alerta', itens: itens.filter((a) => a.data === h && !a.feito) },
    { id: 'passou', titulo: 'Passou e ninguém mandou', dica: 'Ainda dá para mandar os parabéns atrasados', cor: 'perigo', itens: itens.filter((a) => a.data < h && !a.feito) },
    { id: 'feitos', titulo: 'Parabéns enviados', cor: 'ok', itens: itens.filter((a) => !!a.feito) },
    { id: 'logo', titulo: `Chegando (próximos ${antecedencia} dias)`, dica: 'Bom momento para separar o presente/condição', cor: 'info', itens: itens.filter((a) => a.data > h && !a.feito && diffDias(a.data, h) <= antecedencia) },
    { id: 'depois', titulo: 'Mais para frente', cor: 'neutro', itens: itens.filter((a) => a.data > h && !a.feito && diffDias(a.data, h) > antecedencia) },
  ]

  async function marcar(a: Aniversario, acao: 'enviado' | 'pulado' | 'desfazer') {
    setDados((d) => d && {
      ...d,
      itens: d.itens.map((x) => x.cliente_id === a.cliente_id && x.data === a.data
        ? { ...x, feito: acao === 'desfazer' ? null : acao, feito_em: acao === 'desfazer' ? null : new Date().toISOString() } : x),
    })
    try {
      await rpc('marcar_aniversario', { p_cliente_id: a.cliente_id, p_ano: +a.data.slice(0, 4), p_acao: acao })
    } finally {
      recarregar(true)
      recarregarContadores()
    }
  }

  return (
    <>
      <Chips opcoes={[{ v: '7', r: '7 dias' }, { v: '30', r: '30 dias' }, { v: '90', r: '3 meses' }, { v: '365', r: 'Ano todo' }]} valor={dias} onChange={setDias} />
      {carregando && !dados ? <Carregando /> : erro && !dados ? <Erro msg={erro} tentar={() => recarregar()} /> : (
        <>
          {itens.length === 0 ? (
            <Vazio icone="bolo" titulo="Nenhum aniversário no período"
              texto="Cadastre a data de aniversário dos clientes (na venda ou na ficha do cliente) para receber o alerta no dia." />
          ) : grupos.filter((g) => g.itens.length).map((g) => (
            <div key={g.id} className="grupo-aj">
              <h2 className={`grupo-tit grupo-${g.cor}`}>{g.titulo} <span>{g.itens.length}</span></h2>
              {g.dica && <p className="muted mini">{g.dica}</p>}
              <div className="lista-cards">
                {g.itens.map((a) => <CardAniversario key={a.cliente_id + a.data} a={a} hoje={h} admin={admin} onMarcar={(x) => marcar(a, x)} />)}
              </div>
            </div>
          ))}
          {!!dados?.sem_data && (
            <p className="muted mini centro">
              {dados.sem_data} {dados.sem_data === 1 ? 'cliente ainda não tem' : 'clientes ainda não têm'} data de aniversário.{' '}
              <a className="link" href="#/clientes">Completar cadastros</a>
            </p>
          )}
        </>
      )}
    </>
  )
}

function CardAniversario({ a, hoje, admin, onMarcar }: { a: Aniversario; hoje: string; admin: boolean; onMarcar: (x: 'enviado' | 'pulado' | 'desfazer') => Promise<void> }) {
  const { config } = useApp()
  const toast = useToast()
  const d = diffDias(a.data, hoje)
  const tipo = d < 0 ? 'aniversario_atrasado' : 'aniversario'
  const texto = useMemo(() => montarMensagem(config, tipo, {
    nome: primeiroNome(a.nome), assinatura: assinatura(a.vendedor_nome), idade: a.idade ? `${a.idade} anos` : '',
  }), [config, tipo, a])
  const acao = (x: 'enviado' | 'pulado' | 'desfazer', msg?: string) =>
    onMarcar(x).then(() => msg && toast(msg), (e) => toast((e as Error).message, 'erro'))

  return (
    <article className={cx('card lemb', a.feito && 'lemb-feito', d === 0 && !a.feito && 'lemb-hoje')}>
      <header className="lemb-cab">
        <span className={cx('lemb-ic', d === 0 ? 'lemb-ic-alerta' : d < 0 ? 'lemb-ic-perigo' : 'lemb-ic-info')}><Icone nome="bolo" tam={18} /></span>
        <div className="lemb-tit">
          <a href={`#/clientes/${a.cliente_id}`}><strong>{a.nome}</strong></a>
          <span className="muted mini">
            {textoNascimento(a.nasc_dia, a.nasc_mes)} · {diaSemana(a.data, true)}
            {a.idade ? ` · faz ${a.idade} anos` : ''}
          </span>
        </div>
        {a.feito ? <Selo cor={a.feito === 'enviado' ? 'ok' : 'muted'}>{a.feito === 'enviado' ? 'Enviado' : 'Pulado'}</Selo>
          : <Selo cor={d === 0 ? 'alerta' : d < 0 ? 'perigo' : 'neutro'}>{quandoAniversario(d)}</Selo>}
      </header>
      <p className="muted mini lemb-venda">
        {a.ultima_compra ? `Última compra ${dataBR(a.ultima_compra)} · ${dinheiro(a.total_compras)} no total` : 'Ainda sem compras'}
        {admin && a.vendedor_nome && <> · {a.vendedor_nome}</>}
        {a.cashback > 0 && <><br /><Icone nome="cupom" tam={12} /> Tem {dinheiro(a.cashback)} de cashback</>}
      </p>
      {a.feito ? (
        <div className="lemb-rod">
          <span className="muted mini"><Icone nome="check" tam={13} /> {a.feito === 'enviado' ? 'Parabéns enviado' : 'Pulado'} às {horaBR(a.feito_em)}</span>
          <Botao tam="p" variante="fantasma" icone="desfazer" onClick={() => acao('desfazer')}>Desfazer</Botao>
        </div>
      ) : d > 0 ? (
        <div className="lemb-rod">
          <span className="muted mini">A mensagem de parabéns fica pronta no dia.</span>
          {a.whatsapp && <LinkWhats href={linkWhatsApp(a.whatsapp)} tam="p">Conversar</LinkWhats>}
        </div>
      ) : (
        <>
          <EnviarMensagem fone={a.whatsapp} texto={texto} titulo={`Parabéns · ${primeiroNome(a.nome)}`}
            rotulo="Mandar parabéns" onEnviado={() => acao('enviado', 'Parabéns marcado como enviado')} />
          <div className="lemb-rod">
            <Botao tam="p" variante="fantasma" icone="pular" onClick={() => acao('pulado', 'Aniversário pulado')}>Pular</Botao>
            <Botao tam="p" variante="fantasma" icone="check" onClick={() => acao('enviado', 'Marcado como enviado')}>Já mandei</Botao>
          </div>
        </>
      )}
    </article>
  )
}

/** Rótulo curto do tipo para outras telas. */
export const rotuloLembrete = (t: TipoLembrete) => ROTULO_MSG[t]

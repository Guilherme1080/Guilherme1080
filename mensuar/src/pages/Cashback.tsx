import { useEffect, useMemo, useState } from 'react'
import { rpc } from '../lib/api'
import { useApp, useDados, useToast } from '../lib/store'
import { dataBR, dataHoraBR, diffDias, dinheiro, primeiroNome } from '../lib/format'
import { limiteCashback, msgCupom } from '../lib/mensagens'
import type { Cupom } from '../lib/types'
import { Botao, Busca, Cabecalho, Card, Carregando, Erro, Segmentos, Selo, Stat, Vazio, cx, useConfirmar } from '../components/ui'
import { CodigoCupom, EnviarMensagem } from '../components/Mensagem'
import { Icone } from '../components/Icone'

type Situacao = 'ativo' | 'usado' | 'expirado' | 'cancelado' | 'todos'
interface Resumo {
  ativo_valor: number
  ativo_qtd: number
  clientes_com_saldo: number
  vencendo_valor: number
  vencendo_qtd: number
  gerado_mes: number
  usado_mes: number
  nao_enviados: number
}

export const SITUACAO_CUPOM: Record<Cupom['situacao'], { rotulo: string; cor: string }> = {
  ativo: { rotulo: 'Disponível', cor: 'ok' },
  usado: { rotulo: 'Usado', cor: 'muted' },
  expirado: { rotulo: 'Vencido', cor: 'alerta' },
  cancelado: { rotulo: 'Cancelado', cor: 'perigo' },
}

export function origemCupom(c: Cupom) {
  if (c.origem === 'saldo') return `Saldo que sobrou da venda #${c.venda_origem_numero ?? '—'}`
  if (c.origem === 'estorno') return `Devolvido do cancelamento da venda #${c.venda_origem_numero ?? '—'}`
  return `${c.pct ? `${Number(c.pct).toLocaleString('pt-BR')}% ` : ''}da compra #${c.venda_origem_numero ?? '—'}${c.base ? ` (${dinheiro(c.base)})` : ''}`
}

export function Cashback() {
  const { admin, config, hoje } = useApp()
  const [sit, setSit] = useState<Situacao>('ativo')
  const [busca, setBusca] = useState('')
  const [buscaDeb, setBuscaDeb] = useState('')
  const [soNaoEnviados, setSoNaoEnviados] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setBuscaDeb(busca.trim()), 300)
    return () => clearTimeout(t)
  }, [busca])

  const { dados, erro, carregando, recarregar } = useDados(
    () => rpc<{ resumo: Resumo; cupons: Cupom[] }>('listar_cashback', { p_filtros: { situacao: sit, busca: buscaDeb } }),
    [sit, buscaDeb],
  )
  const r = dados?.resumo
  const cupons = (dados?.cupons || []).filter((c) => !soNaoEnviados || (c.situacao === 'ativo' && !c.enviado_em))

  return (
    <div className="pagina">
      <Cabecalho titulo="Cashback" sub={`${config.cashback_pct}% de volta em cada compra · paga até ${limiteCashback(config)} da próxima`}
        acao={admin && <a className="btn btn-fantasma btn-p" href="#/config"><Icone nome="config" tam={16} /><span className="btn-txt">Regras</span></a>} />

      {!config.cashback_ativo && (
        <div className="alerta alerta-alerta"><Icone nome="alerta" /><span>O cashback está <b>desligado</b>: vendas novas não geram cupom. Os cupons já emitidos continuam valendo.</span></div>
      )}

      {r && (
        <div className="grade-4">
          <Stat destaque rotulo="Disponível com clientes" valor={dinheiro(r.ativo_valor)} sub={`${r.ativo_qtd} ${r.ativo_qtd === 1 ? 'cupom' : 'cupons'} · ${r.clientes_com_saldo} ${r.clientes_com_saldo === 1 ? 'cliente' : 'clientes'}`} />
          <Stat rotulo="Vence em 15 dias" valor={dinheiro(r.vencendo_valor)} sub={`${r.vencendo_qtd} ${r.vencendo_qtd === 1 ? 'cupom' : 'cupons'}`} />
          <Stat rotulo="Gerado no mês" valor={dinheiro(r.gerado_mes)} />
          <Stat rotulo="Usado no mês" valor={dinheiro(r.usado_mes)} sub="abatido em compras" />
        </div>
      )}
      {!!r?.nao_enviados && (
        <button type="button" className={cx('alerta alerta-info alerta-btn', soNaoEnviados && 'on')} onClick={() => { setSit('ativo'); setSoNaoEnviados(!soNaoEnviados) }}>
          <Icone nome="whatsapp" />
          <span><b>{r.nao_enviados}</b> {r.nao_enviados === 1 ? 'cupom ainda não foi enviado' : 'cupons ainda não foram enviados'} ao cliente. {soNaoEnviados ? 'Mostrar todos' : 'Ver só esses'}</span>
        </button>
      )}

      <Busca valor={busca} onChange={setBusca} placeholder="Buscar cliente, telefone ou código" />
      <Segmentos
        opcoes={[{ v: 'ativo', r: 'Disponíveis' }, { v: 'usado', r: 'Usados' }, { v: 'expirado', r: 'Vencidos' }, { v: 'todos', r: 'Todos' }]}
        valor={sit === 'cancelado' ? 'todos' : sit}
        onChange={(v) => { setSit(v); if (v !== 'ativo') setSoNaoEnviados(false) }}
      />

      {carregando && !dados ? <Carregando /> : erro && !dados ? <Erro msg={erro} tentar={() => recarregar()} /> : cupons.length === 0 ? (
        <Vazio icone="cupom" titulo={buscaDeb ? 'Nenhum cupom encontrado' : 'Nenhum cupom aqui'}
          texto={sit === 'ativo' && !buscaDeb ? 'Cada venda com cliente cadastrado gera um cupom de cashback automaticamente.' : undefined} />
      ) : (
        <div className="lista-cards">
          {cupons.map((c) => <CardCupom key={c.id} c={c} hoje={hoje} onMudou={() => recarregar(true)} />)}
        </div>
      )}

      <ComoFunciona />
    </div>
  )
}

export function CardCupom({ c, hoje, onMudou, semCliente }: { c: Cupom; hoje: string; onMudou: () => void; semCliente?: boolean }) {
  const { admin, config } = useApp()
  const toast = useToast()
  const confirmar = useConfirmar()
  const st = SITUACAO_CUPOM[c.situacao]
  const dVence = c.expira_em ? diffDias(c.expira_em, hoje) : null
  const texto = useMemo(() => msgCupom(config, { cliente: c.cliente_nome || '', vendedor: c.vendedor_nome || null, codigo: c.codigo, valor: c.valor, expira: c.expira_em }), [config, c])

  async function enviado() {
    try {
      await rpc('marcar_cupom_enviado', { p_id: c.id })
      onMudou()
    } catch { /* o WhatsApp já abriu */ }
  }
  async function cancelar() {
    const r = await confirmar({ titulo: `Cancelar o cupom ${c.codigo}?`, texto: `${dinheiro(c.valor)} de ${c.cliente_nome}. O cliente não poderá mais usar este código.`, ok: 'Cancelar cupom', perigo: true, pedirMotivo: 'Motivo' })
    if (!r) return
    try {
      await rpc('cancelar_cupom', { p_id: c.id, p_motivo: r.motivo })
      toast('Cupom cancelado')
      onMudou()
    } catch (e) {
      toast((e as Error).message, 'erro')
    }
  }

  return (
    <article className={cx('card cupom', c.situacao !== 'ativo' && 'cupom-off')}>
      <header className="cupom-cab">
        <div className="cupom-valor">
          <strong>{dinheiro(c.situacao === 'usado' && c.valor_abatido != null ? c.valor_abatido : c.valor)}</strong>
          <CodigoCupom codigo={c.codigo} />
        </div>
        <Selo cor={st.cor}>{st.rotulo}</Selo>
      </header>
      {!semCliente && c.cliente_nome && (
        <a className="cupom-cli" href={`#/clientes/${c.cliente_id}`}><Icone nome="usuario" tam={14} /> {c.cliente_nome}</a>
      )}
      <p className="muted mini">{origemCupom(c)}{c.vendedor_nome && admin ? ` · ${c.vendedor_nome}` : ''}</p>
      {c.situacao === 'ativo' && (
        <p className={cx('mini', dVence !== null && dVence <= 15 ? 'alerta-txt' : 'muted')}>
          {c.expira_em ? (dVence === 0 ? 'Vence hoje' : `Vale até ${dataBR(c.expira_em)} (${dVence} ${dVence === 1 ? 'dia' : 'dias'})`) : 'Não vence'}
          {' · '}{c.enviado_em ? <>enviado em {dataHoraBR(c.enviado_em)}</> : <b>ainda não enviado</b>}
        </p>
      )}
      {c.situacao === 'usado' && (
        <p className="muted mini">
          Usado em {dataHoraBR(c.usado_em)}{c.venda_uso_numero ? ` na venda #${c.venda_uso_numero}` : ''}
          {c.valor_abatido != null && c.valor_abatido < c.valor && <> · abateu {dinheiro(c.valor_abatido)} de {dinheiro(c.valor)} (o resto virou outro cupom)</>}
        </p>
      )}
      {c.situacao === 'expirado' && <p className="muted mini">Venceu em {dataBR(c.expira_em)}</p>}
      {c.situacao === 'cancelado' && <p className="muted mini">Cancelado em {dataHoraBR(c.cancelado_em)}{c.motivo ? ` · ${c.motivo}` : ''}</p>}

      {c.situacao === 'ativo' && (
        <div className="cupom-acoes">
          <EnviarMensagem semPrevia fone={c.cliente_whatsapp} texto={texto} tam="p" titulo={`Cupom · ${primeiroNome(c.cliente_nome)}`}
            rotulo={c.enviado_em ? 'Reenviar' : 'Enviar cupom'} onEnviado={enviado} />
          {admin && <Botao tam="p" variante="fantasma" onClick={cancelar}>Cancelar</Botao>}
        </div>
      )}
    </article>
  )
}

function ComoFunciona() {
  const { config } = useApp()
  const pct = config.cashback_pct
  const lim = 100 - config.cashback_min_pago_pct
  const ex1 = 500
  const gera = Math.round(ex1 * pct) / 100
  const ex2 = 300
  const max = Math.floor(ex2 * lim) / 100
  const usa = Math.min(gera, max)
  return (
    <Card titulo="Como funciona" className="como-funciona">
      <ol className="passos-txt">
        <li>Toda venda com cliente cadastrado gera <b>{pct}%</b> de cashback num <b>cupom com código único</b>{config.cashback_validade_dias > 0 ? `, válido por ${config.cashback_validade_dias} dias` : ''}.</li>
        <li>O cupom é enviado pelo WhatsApp (botão logo depois da venda, ou aqui).</li>
        <li>Na próxima compra o cliente informa o código. O cashback paga <b>no máximo {lim.toLocaleString('pt-BR')}%</b> — ele paga pelo menos {config.cashback_min_pago_pct.toLocaleString('pt-BR')}% do valor. Ninguém leva peça de graça.</li>
        <li>Usou, o código é <b>cortado</b> e não vale mais. Se sobrar saldo, vira um cupom novo automaticamente. Também dá para não usar e ir acumulando.</li>
        <li>A compra em que o cliente usa o cashback <b>não gera cashback novo</b>. Ele volta a ganhar na compra seguinte, paga sem cashback.</li>
      </ol>
      <p className="muted mini">
        Exemplo: compra de {dinheiro(ex1)} gera {dinheiro(gera)}. Numa compra seguinte de {dinheiro(ex2)}, o cashback abate {dinheiro(usa)}
        {usa < gera ? ` (limite de ${lim.toLocaleString('pt-BR')}%) e os ${dinheiro(gera - usa)} restantes viram outro cupom` : ''}; o cliente paga {dinheiro(ex2 - usa)}.
      </p>
    </Card>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { rpc } from '../lib/api'
import { ir, useApp, useDados, useToast } from '../lib/store'
import { dataBR, dataHoraBR, diaSemana, dinheiro, foneBR, horaBR, somarDias } from '../lib/format'
import { linkWhatsApp } from '../lib/whatsapp'
import type { Venda } from '../lib/types'
import { Botao, Busca, Cabecalho, Campo, Carregando, Chips, Erro, Folha, LinkWhats, Selo, Stat, Vazio, cx, useConfirmar } from '../components/ui'
import { Icone } from '../components/Icone'
import { MedidasCliente } from '../components/Medidas'

type Periodo = 'hoje' | 'ontem' | 'semana' | 'mes' | 'mes-ant' | 'custom'

function intervalo(p: Periodo, hoje: string, de: string, ate: string): [string, string] {
  const iniMes = hoje.slice(0, 8) + '01'
  switch (p) {
    case 'hoje': return [hoje, hoje]
    case 'ontem': return [somarDias(hoje, -1), somarDias(hoje, -1)]
    case 'semana': {
      const w = new Date(hoje + 'T12:00:00Z').getUTCDay()
      return [somarDias(hoje, -((w + 6) % 7)), hoje]
    }
    case 'mes': return [iniMes, hoje]
    case 'mes-ant': {
      const fimAnt = somarDias(iniMes, -1)
      return [fimAnt.slice(0, 8) + '01', fimAnt]
    }
    default: return [de || iniMes, ate || hoje]
  }
}

export function Vendas() {
  const { admin, vendedores, hoje } = useApp()
  const [periodo, setPeriodo] = useState<Periodo>('mes')
  const [de, setDe] = useState(hoje.slice(0, 8) + '01')
  const [ate, setAte] = useState(hoje)
  const [vend, setVend] = useState('')
  const [busca, setBusca] = useState('')
  const [buscaDeb, setBuscaDeb] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setBuscaDeb(busca.trim()), 350)
    return () => clearTimeout(t)
  }, [busca])
  const [ini, fim] = intervalo(periodo, hoje, de, ate)
  const { dados, erro, carregando, recarregar } = useDados(
    () => rpc<Venda[]>('listar_vendas', { p_filtros: { de: ini, ate: fim, vendedor_id: vend || null, busca: buscaDeb || null } }),
    [ini, fim, vend, buscaDeb],
  )

  const lista = dados || []
  const validas = lista.filter((v) => !v.cancelada)
  const total = validas.reduce((s, v) => s + v.total, 0)
  const pecas = validas.reduce((s, v) => s + v.itens.reduce((a, i) => a + i.quantidade, 0), 0)

  const porDia = useMemo(() => {
    const g: [string, Venda[]][] = []
    lista.forEach((v) => {
      const ult = g[g.length - 1]
      if (ult && ult[0] === v.data) ult[1].push(v)
      else g.push([v.data, [v]])
    })
    return g
  }, [lista])

  function exportar() {
    const linhas = [['Numero', 'Data', 'Vendedor', 'Cliente', 'WhatsApp', 'Itens', 'Pecas', 'Subtotal', 'Desconto', 'Cashback usado', 'Total', 'Pagamento', 'Parcelas', 'Cashback gerado', 'Cupons usados', 'Cancelada', 'Observacoes']]
    lista.forEach((v) => linhas.push([
      String(v.numero), dataBR(v.data), v.vendedor_nome, v.cliente_nome || '', foneBR(v.cliente_whatsapp),
      v.itens.map((i) => `${i.quantidade}x ${i.produto_nome}${i.tamanho ? ` (${i.tamanho})` : ''}${i.brinde ? ' [brinde]' : ''}`).join(' | '),
      String(v.itens.reduce((a, i) => a + i.quantidade, 0)),
      v.subtotal.toFixed(2).replace('.', ','), v.desconto.toFixed(2).replace('.', ','), Number(v.cashback_usado || 0).toFixed(2).replace('.', ','), v.total.toFixed(2).replace('.', ','),
      v.forma_pagamento, v.parcelas ? String(v.parcelas) : '',
      (v.cupons_gerados || []).filter((c) => c.origem === 'venda').reduce((t, c) => t + Number(c.valor), 0).toFixed(2).replace('.', ','),
      (v.cupons_usados || []).map((c) => c.codigo).join(' '),
      v.cancelada ? 'sim' : 'não', v.observacoes || '',
    ]))
    const csv = '﻿' + linhas.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `vendas-menswear-${ini}-a-${fim}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="pagina">
      <Cabecalho titulo={admin ? 'Vendas' : 'Minhas vendas'}
        acao={admin ? (
          <div className="linha-btns-cab">
            {lista.length > 0 && <Botao tam="p" icone="download" onClick={exportar} aria-label="Exportar planilha">CSV</Botao>}
            <Botao tam="p" variante="primario" icone="plus" onClick={() => ir('nova-venda')}>Nova</Botao>
          </div>
        ) : undefined} />

      <div className="rolagem-x">
        <Chips<Periodo> opcoes={[{ v: 'hoje', r: 'Hoje' }, { v: 'ontem', r: 'Ontem' }, { v: 'semana', r: 'Semana' }, { v: 'mes', r: 'Este mês' }, { v: 'mes-ant', r: 'Mês passado' }, { v: 'custom', r: 'Período…' }]}
          valor={periodo} onChange={setPeriodo} />
      </div>
      {periodo === 'custom' && (
        <div className="grade-2">
          <Campo rotulo="De"><input type="date" value={de} max={ate} onChange={(e) => e.target.value && setDe(e.target.value)} /></Campo>
          <Campo rotulo="Até"><input type="date" value={ate} min={de} max={hoje} onChange={(e) => e.target.value && setAte(e.target.value)} /></Campo>
        </div>
      )}
      {admin && (
        <div className="rolagem-x">
          <Chips opcoes={[{ v: '', r: 'Todos' }, ...vendedores.map((v) => ({ v: v.id, r: v.nome }))]} valor={vend} onChange={setVend} />
        </div>
      )}
      <Busca valor={busca} onChange={setBusca} placeholder="Cliente, produto, nº da venda…" />

      <div className="grade-3">
        <Stat rotulo="Total" valor={dinheiro(total)} destaque />
        <Stat rotulo="Vendas" valor={validas.length} />
        <Stat rotulo="Peças" valor={pecas} />
      </div>

      {carregando && !dados ? <Carregando /> : erro && !dados ? <Erro msg={erro} tentar={() => recarregar()} /> : lista.length === 0 ? (
        <Vazio icone="recibo" titulo="Nenhuma venda no período" />
      ) : (
        porDia.map(([dia, vs]) => (
          <div key={dia} className="grupo-dia">
            <h2 className="grupo-tit">
              {diaSemana(dia, true)}, {dataBR(dia)}
              <span>{dinheiro(vs.filter((v) => !v.cancelada).reduce((s, v) => s + v.total, 0))}</span>
            </h2>
            <div className="lista-cards">
              {vs.map((v) => <CardVenda key={v.id} v={v} aoMudar={() => recarregar(true)} />)}
            </div>
          </div>
        ))
      )}
    </div>
  )
}

export function CardVenda({ v, aoMudar }: { v: Venda; aoMudar: () => void }) {
  const [aberta, setAberta] = useState(false)
  const pecas = v.itens.reduce((a, i) => a + i.quantidade, 0)
  return (
    <>
      <article className={cx('card venda card-click', v.cancelada && 'venda-cancelada')} onClick={() => setAberta(true)}>
        <div className="venda-topo">
          <strong className="trunca">{v.cliente_nome || 'Cliente sem cadastro'}</strong>
          <strong className="nowrap">{dinheiro(v.total)}</strong>
        </div>
        <p className="muted mini trunca">{v.itens.map((i) => `${i.quantidade}× ${i.produto_nome}`).join(', ')}</p>
        <div className="venda-rodape">
          <span className="muted mini">#{v.numero} · {horaBR(v.criado_em)} · {v.vendedor_nome} · {v.forma_pagamento}{v.parcelas ? ` ${v.parcelas}x` : ''} · {pecas} pç</span>
          <span className="venda-selos">
            {v.troca_numero && <Selo cor="alerta">troca #{v.troca_numero}</Selo>}
            {v.ajustes > 0 && <Selo cor="info">ajuste</Selo>}
            {v.cashback_usado > 0 && <Selo cor="ok">cashback</Selo>}
            {v.cancelada && <Selo cor="perigo">cancelada</Selo>}
          </span>
        </div>
      </article>
      {aberta && <DetalheVenda v={v} fechar={() => setAberta(false)} aoMudar={aoMudar} />}
    </>
  )
}

function DetalheVenda({ v, fechar, aoMudar }: { v: Venda; fechar: () => void; aoMudar: () => void }) {
  const { admin, config, recarregarContadores } = useApp()
  const toast = useToast()
  const confirmar = useConfirmar()
  const gerado = (v.cupons_gerados || []).find((c) => c.origem === 'venda')
  const saldo = (v.cupons_gerados || []).find((c) => c.origem === 'saldo')
  async function cancelar() {
    const r = await confirmar({
      titulo: `Cancelar venda #${v.numero}?`,
      texto: <>A venda de <b>{dinheiro(v.total)}</b> deixa de contar nas metas e relatórios.{v.ajustes > 0 && ' Os ajustes ligados a ela também serão cancelados.'}
        {gerado && ' O cupom de cashback gerado por ela é cancelado.'}{v.cashback_usado > 0 && ' O cashback usado volta para o cliente.'}</>,
      ok: 'Cancelar venda', perigo: true, pedirMotivo: 'Motivo',
    })
    if (!r) return
    try {
      const res = await rpc<{ ok: boolean; avisos?: string[] }>('cancelar_venda', { p_id: v.id, p_motivo: r.motivo })
      toast(['Venda cancelada.', ...(res?.avisos || [])].join(' '), res?.avisos?.length ? 'info' : 'ok')
      recarregarContadores()
      fechar()
      aoMudar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    }
  }
  return (
    <Folha aberta fechar={fechar} titulo={`Venda #${v.numero}`}
      rodape={admin && !v.cancelada && !v.troca_numero ? <Botao variante="fantasma" className="perigo-txt" icone="fechar" onClick={cancelar}>Cancelar venda</Botao> : undefined}>
      {v.cancelada && <div className="erro-box">Venda cancelada{v.motivo_cancelamento ? `: ${v.motivo_cancelamento}` : ''}</div>}
      <dl className="resumo">
        <div><dt>Data</dt><dd>{dataBR(v.data)} · lançada {dataHoraBR(v.criado_em)}</dd></div>
        <div><dt>Vendedor</dt><dd>{v.vendedor_nome}</dd></div>
        <div><dt>Cliente</dt><dd>
          {v.cliente_id ? <a className="link" href={`#/clientes/${v.cliente_id}`} onClick={fechar}>{v.cliente_nome}</a> : v.cliente_nome || 'Sem cadastro'}
          {v.cliente_whatsapp && <span className="muted"> · {foneBR(v.cliente_whatsapp)}</span>}
        </dd></div>
        <div><dt>Pagamento</dt><dd>{v.forma_pagamento}{v.parcelas ? ` em ${v.parcelas}x` : ''}</dd></div>
      </dl>
      {v.cliente_id && <MedidasCliente clienteId={v.cliente_id} />}
      <ul className="resumo-itens">
        {v.itens.map((i, k) => (
          <li key={k}><span>{i.quantidade}× {i.produto_nome}{i.tamanho ? ` (${i.tamanho})` : ''}{i.brinde && <> <Selo cor="ok">brinde</Selo></>}</span><span>{i.brinde ? 'Grátis' : dinheiro(i.valor_unit * i.quantidade)}</span></li>
        ))}
        {v.desconto > 0 && <li><span>Desconto</span><span>− {dinheiro(v.desconto)}</span></li>}
        {v.cashback_usado > 0 && <li><span>Cashback ({v.cupons_usados.map((c) => c.codigo).join(', ')})</span><span>− {dinheiro(v.cashback_usado)}</span></li>}
        <li className="resumo-total"><span>{v.cashback_usado > 0 ? 'Pago' : 'Total'}</span><strong>{dinheiro(v.total)}</strong></li>
      </ul>
      {(gerado || saldo) && (
        <div className="aviso-suave mini">
          <Icone nome="cupom" tam={14} />{' '}
          {gerado && <>Gerou <b>{dinheiro(gerado.valor)}</b> de cashback ({gerado.codigo} · {gerado.situacao === 'ativo' ? 'disponível' : gerado.situacao === 'usado' ? 'já usado' : gerado.situacao === 'expirado' ? 'vencido' : 'cancelado'}). </>}
          {saldo && <>Sobra do cashback: <b>{dinheiro(saldo.valor)}</b> ({saldo.codigo}).</>}
        </div>
      )}
      {!v.cancelada && v.delta_elegivel && <p className="muted mini"><Icone nome="dinheiro" tam={13} /> Conta para a guelta ({config.delta_pct}%): {v.forma_pagamento} sem desconto.</p>}
      {!v.cancelada && v.abaixo_tabela && <p className="muted mini"><Icone nome="dinheiro" tam={13} /> Vendida abaixo do preço de tabela: não entra na guelta.</p>}
      {v.troca_numero && <p className="aviso-suave mini"><Icone nome="atualizar" tam={14} /> Diferença paga pelo cliente na <a className="link" href="#/trocas" onClick={fechar}>troca #{v.troca_numero}</a>. Para desfazer, cancele a troca.</p>}
      {v.observacoes && <p className="obs">{v.observacoes}</p>}
      {v.ajustes > 0 && <a className="link" href="#/ajustes" onClick={fechar}><Icone nome="tesoura" tam={14} /> Ver ajustes</a>}
      {v.cliente_whatsapp && <LinkWhats href={linkWhatsApp(v.cliente_whatsapp)} bloco>Conversar no WhatsApp</LinkWhats>}
    </Folha>
  )
}

import { useState } from 'react'
import { rpc } from '../lib/api'
import { ir, useApp, useDados } from '../lib/store'
import { calcularMeta, dataBR, dataCurta, dinheiro, dinheiroCurto, diffDias, horaBR, mesNome, numero, pct, primeiroNome } from '../lib/format'
import type { Ajuste, Painel, VendedorStats } from '../lib/types'
import { Barra, Botao, Card, Carregando, Erro, NavMes, Segmentos, Selo, Stat, cx } from '../components/ui'
import { Icone } from '../components/Icone'

export function Inicio() {
  const { usuario, admin, hoje } = useApp()
  const [am, setAm] = useState({ ano: +hoje.slice(0, 4), mes: +hoje.slice(5, 7) })
  // Valores da loja começam escondidos (o celular/computador fica no balcão, à vista dos clientes)
  const [ver, setVer] = useState(false)
  const { dados, erro, carregando, recarregar } = useDados(
    () => rpc<Painel>('painel', { p_ano: am.ano, p_mes: am.mes }),
    [am.ano, am.mes],
    { intervalo: 60000 },
  )

  const saudacao = (() => {
    const h = +new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }).format(new Date())
    return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
  })()

  return (
    <div className="pagina">
      <div className="inicio-cab">
        <div>
          <p className="muted">{saudacao},</p>
          <h1>{admin ? 'Loja Mens Wear' : primeiroNome(usuario?.nome)}</h1>
        </div>
        <div className="inicio-acoes">
          {(!admin || ver) && <NavMes ano={am.ano} mes={am.mes} onChange={(ano, mes) => setAm({ ano, mes })} />}
          {admin && (
            <button type="button" className={cx('btn-olho', ver && 'btn-olho-on')} onClick={() => setVer(!ver)}
              aria-label={ver ? 'Esconder valores' : 'Mostrar valores'} title={ver ? 'Esconder valores' : 'Mostrar valores'}>
              <Icone nome={ver ? 'olhoFechado' : 'olho'} tam={20} />
            </button>
          )}
        </div>
      </div>

      {carregando && !dados ? (
        <Carregando />
      ) : erro && !dados ? (
        <Erro msg={erro} tentar={() => recarregar()} />
      ) : dados ? (
        admin ? <PainelAdmin p={dados} ver={ver} mostrar={() => setVer(true)} /> : <PainelVendedor p={dados} />
      ) : null}
    </div>
  )
}

// =====================================================================  ADMIN
function PainelAdmin({ p, ver, mostrar }: { p: Painel; ver: boolean; mostrar: () => void }) {
  const { loja, periodo } = p
  const m = calcularMeta({ meta: loja.meta, vendidoMes: loja.vendido_mes, vendidoAntesHoje: loja.vendido_antes_hoje, vendidoHoje: loja.vendido_hoje, periodo })
  const ticket = loja.qtd_mes ? loja.vendido_mes / loja.qtd_mes : 0
  const pa = loja.qtd_mes ? loja.pecas_mes / loja.qtd_mes : 0

  return (
    <>
      {(m.mesAtual || !ver) && (
        <div className="grade-2 hoje-cards">
          {ver ? (
            <Card className="card-hoje">
              <span className="stat-rot">Vendido hoje</span>
              <strong className="valor-g">{dinheiro(loja.vendido_hoje)}</strong>
              <span className="muted">{loja.qtd_hoje} {loja.qtd_hoje === 1 ? 'venda' : 'vendas'}</span>
            </Card>
          ) : (
            <button type="button" className="card card-hoje card-oculto" onClick={mostrar}>
              <span className="stat-rot">Vendas da loja</span>
              <strong className="valor-g">R$ •••••</strong>
              <span className="muted"><Icone nome="olho" tam={14} /> Toque para ver</span>
            </button>
          )}
          <Botao variante="primario" tam="g" icone="plus" className="btn-nova-venda" onClick={() => ir('nova-venda')}>
            Nova venda
          </Botao>
        </div>
      )}

      <ParaHoje />
      <AlertasAjustes ajustes={p.ajustes} hoje={periodo.hoje} />

      {ver && <>
      <MetaCard titulo={`Meta da loja · ${mesNome(periodo.ano, periodo.mes)}`} meta={loja.meta} vendido={loja.vendido_mes} m={m} periodo={periodo}
        vendidoHoje={loja.vendido_hoje} semMeta={<>Cadastre as metas em <a href="#/metas">Metas</a>.</>}
        nota={!loja.meta_definida && loja.meta > 0 ? 'Meta da loja = soma das metas dos vendedores' : undefined} />

      <Card titulo="Vendedores" acao={<a className="link" href="#/metas">Metas</a>}>
        {p.vendedores.length === 0 ? (
          <p className="muted">Nenhum vendedor cadastrado.</p>
        ) : (
          <div className="lista-vend">
            {p.vendedores.map((v) => (
              <LinhaVendedor key={v.id} v={v} periodo={periodo} />
            ))}
          </div>
        )}
      </Card>

      <Ranking vendedores={p.vendedores} periodo={periodo} />

      <div className="grade-4">
        <Stat rotulo="Vendas no mês" valor={loja.qtd_mes} />
        <Stat rotulo="Ticket médio" valor={dinheiroCurto(ticket)} />
        <Stat rotulo="Peças por venda" valor={numero(pa)} sub={`${loja.pecas_mes} peças`} />
        <Stat rotulo="Clientes novos" valor={p.clientes_novos_mes} />
      </div>

      <GraficoDias dias={p.por_dia} hoje={periodo.hoje} />

      <div className="grade-2-desk">
        <TopProdutos p={p} />
        <Pagamentos p={p} />
      </div>

      <UltimasVendas p={p} />
      </>}
    </>
  )
}

// =====================================================================  VENDEDOR
function PainelVendedor({ p }: { p: Painel }) {
  const { usuario } = useApp()
  const { periodo } = p
  const eu = p.vendedores.find((v) => v.id === usuario?.id)
  const meta = eu?.meta || 0
  const m = calcularMeta({ meta, vendidoMes: eu?.vendido_mes || 0, vendidoAntesHoje: eu?.vendido_antes_hoje || 0, vendidoHoje: eu?.vendido_hoje || 0, periodo })
  const posMes = [...p.vendedores].sort((a, b) => b.vendido_mes - a.vendido_mes).findIndex((v) => v.id === usuario?.id) + 1
  const ticket = eu?.qtd_mes ? eu.vendido_mes / eu.qtd_mes : 0
  const pa = eu?.qtd_mes ? eu.pecas_mes / eu.qtd_mes : 0

  return (
    <>
      {m.mesAtual && meta > 0 && (
        <Card className={cx('card-dia', m.faltaHoje === 0 && 'card-dia-ok')}>
          <div className="dia-topo">
            <Icone nome={m.faltaHoje === 0 ? 'trofeu' : 'alvo'} tam={22} />
            <span>Meta de hoje · {dataCurta(periodo.hoje)}</span>
          </div>
          {m.faltaHoje === 0 ? (
            <strong className="valor-g">Meta do dia batida! 🎉</strong>
          ) : (
            <>
              <span className="muted">Falta vender hoje</span>
              <strong className="valor-g">{dinheiro(m.faltaHoje)}</strong>
            </>
          )}
          <Barra valor={m.metaDia ? (eu?.vendido_hoje || 0) / m.metaDia : 0} cor={m.faltaHoje === 0 ? 'ok' : undefined} alto />
          <div className="dia-rodape">
            <span>Hoje: <b>{dinheiro(eu?.vendido_hoje)}</b></span>
            <span>Meta do dia: <b>{dinheiro(m.metaDia)}</b></span>
          </div>
        </Card>
      )}

      <MetaCard titulo={`Minha meta · ${mesNome(periodo.ano, periodo.mes)}`} meta={meta} vendido={eu?.vendido_mes || 0} m={m} periodo={periodo}
        vendidoHoje={eu?.vendido_hoje || 0} semMeta="Sua meta deste mês ainda não foi cadastrada pelo administrador." />

      <div className="grade-4">
        <Stat rotulo="Posição no mês" valor={posMes ? `${posMes}º` : '—'} sub={`de ${p.vendedores.length}`} />
        <Stat rotulo="Vendas no mês" valor={eu?.qtd_mes || 0} />
        <Stat rotulo="Ticket médio" valor={dinheiroCurto(ticket)} />
        <Stat rotulo="Peças por venda" valor={numero(pa)} />
      </div>

      <ParaHoje />
      <AlertasAjustes ajustes={p.ajustes} hoje={periodo.hoje} />

      <Ranking vendedores={p.vendedores} periodo={periodo} destaque={usuario?.id} />

      <GraficoDias dias={p.por_dia} hoje={periodo.hoje} titulo="Minhas vendas por dia" />
      <div className="grade-2-desk">
        <TopProdutos p={p} />
        <Pagamentos p={p} />
      </div>
      <UltimasVendas p={p} />
    </>
  )
}

// =====================================================================  COMPONENTES
type M = ReturnType<typeof calcularMeta>

function MetaCard({ titulo, meta, vendido, m, periodo, vendidoHoje, semMeta, nota }: {
  titulo: string; meta: number; vendido: number; m: M; periodo: Painel['periodo']; vendidoHoje: number; semMeta: React.ReactNode; nota?: string
}) {
  if (!meta) {
    return (
      <Card titulo={titulo}>
        <div className="meta-num">
          <strong className="valor-g">{dinheiro(vendido)}</strong>
          <span className="muted">vendido no mês</span>
        </div>
        <p className="aviso-suave">{semMeta}</p>
      </Card>
    )
  }
  const statusTxt = { batida: 'Meta batida!', ritmo: 'No ritmo', abaixo: 'Abaixo do ritmo', 'sem-meta': '' }[m.status]
  const statusCor = { batida: 'ok', ritmo: 'info', abaixo: 'alerta', 'sem-meta': 'neutro' }[m.status]
  return (
    <Card titulo={titulo} acao={<Selo cor={statusCor}>{statusTxt}</Selo>} className="card-meta">
      <div className="meta-num">
        <strong className="valor-g">{dinheiro(vendido)}</strong>
        <span className="muted">de {dinheiro(meta)}</span>
      </div>
      <div className="meta-barra">
        <Barra valor={m.progresso} cor={m.status === 'batida' ? 'ok' : m.status === 'abaixo' ? 'alerta' : undefined} alto />
        {m.mesAtual && <span className="meta-marca" style={{ left: `${Math.min(100, (m.diasDecorridos / periodo.dias_mes) * 100)}%` }} title="Onde deveria estar hoje" />}
      </div>
      <div className="meta-pct">
        <b>{pct(m.progresso)}</b>
        <span className="muted">{m.mesAtual ? `Dia ${m.diasDecorridos} de ${periodo.dias_mes}` : m.mesPassado ? 'Mês encerrado' : 'Mês futuro'}</span>
      </div>
      <div className="grade-3 meta-stats">
        <Stat rotulo="Falta no mês" valor={dinheiroCurto(m.falta)} destaque={m.falta > 0} />
        <Stat rotulo={m.mesAtual ? 'Meta por dia' : 'Média diária'} valor={dinheiroCurto(m.mesAtual || !m.mesPassado ? m.metaDia : vendido / periodo.dias_mes)}
          sub={m.mesAtual ? `${periodo.dias_restantes} ${periodo.dias_restantes === 1 ? 'dia restante' : 'dias restantes'}` : undefined} />
        {m.mesAtual ? (
          <Stat rotulo="Falta hoje" valor={dinheiroCurto(m.faltaHoje)} sub={`vendido hoje ${dinheiroCurto(vendidoHoje)}`} />
        ) : (
          <Stat rotulo="Resultado" valor={pct(m.progresso)} />
        )}
      </div>
      {m.mesAtual && m.diasDecorridos > 1 && (
        <p className="muted meta-proj">
          <Icone nome="grafico" tam={14} /> No ritmo atual, o mês fecha em <b>{dinheiro(m.projecao)}</b> ({pct(m.projecao / meta)} da meta)
        </p>
      )}
      {nota && <p className="muted meta-proj">{nota}</p>}
    </Card>
  )
}

function LinhaVendedor({ v, periodo }: { v: VendedorStats; periodo: Painel['periodo'] }) {
  const m = calcularMeta({ meta: v.meta, vendidoMes: v.vendido_mes, vendidoAntesHoje: v.vendido_antes_hoje, vendidoHoje: v.vendido_hoje, periodo })
  return (
    <div className="vend">
      <div className="vend-topo">
        <span className="avatar avatar-p">{v.nome[0]}</span>
        <strong className="vend-nome">{v.nome}{!v.ativo && <small className="muted"> (inativo)</small>}</strong>
        <span className="vend-pct">{v.meta ? pct(m.progresso) : '—'}</span>
      </div>
      <Barra valor={m.progresso} cor={m.status === 'batida' ? 'ok' : m.status === 'abaixo' ? 'alerta' : undefined} />
      <div className="vend-info">
        <span>{dinheiro(v.vendido_mes)}{v.meta ? <span className="muted"> / {dinheiroCurto(v.meta)}</span> : <span className="muted"> · sem meta</span>}</span>
        {v.meta > 0 && <span className="muted">falta {dinheiroCurto(m.falta)}</span>}
      </div>
      {m.mesAtual && v.meta > 0 && (
        <div className="vend-hoje">
          <span>Hoje {dinheiroCurto(v.vendido_hoje)} de {dinheiroCurto(m.metaDia)}</span>
          {m.faltaHoje === 0 ? <Selo cor="ok">dia batido</Selo> : <span className="muted">falta {dinheiroCurto(m.faltaHoje)}</span>}
        </div>
      )}
    </div>
  )
}

function Ranking({ vendedores, periodo, destaque }: { vendedores: VendedorStats[]; periodo: Painel['periodo']; destaque?: string }) {
  const mesAtual = periodo.hoje >= periodo.inicio && periodo.hoje <= periodo.fim
  const [aba, setAba] = useState<'hoje' | 'semana' | 'mes'>(mesAtual ? 'semana' : 'mes')
  const chave = aba === 'hoje' ? 'vendido_hoje' : aba === 'semana' ? 'vendido_semana' : 'vendido_mes'
  const lista = [...vendedores].filter((v) => v.ativo || v[chave] > 0).sort((a, b) => b[chave] - a[chave])
  const max = Math.max(...lista.map((v) => v[chave]), 1)
  const medalha = ['🥇', '🥈', '🥉']
  return (
    <Card titulo={<><Icone nome="trofeu" tam={18} /> Ranking</>}>
      {mesAtual ? (
        <Segmentos opcoes={[{ v: 'hoje', r: 'Hoje' }, { v: 'semana', r: 'Semana' }, { v: 'mes', r: 'Mês' }]} valor={aba} onChange={setAba} />
      ) : (
        <p className="muted">{mesNome(periodo.ano, periodo.mes)}</p>
      )}
      {aba === 'semana' && <p className="muted mini">Desde segunda, {dataBR(periodo.semana_inicio, false)}</p>}
      <ol className="ranking">
        {lista.map((v, i) => (
          <li key={v.id} className={cx(destaque === v.id && 'rank-eu')}>
            <span className="rank-pos">{v[chave] > 0 && i < 3 ? medalha[i] : `${i + 1}º`}</span>
            <div className="rank-corpo">
              <div className="rank-linha">
                <strong>{v.nome}</strong>
                <span>{dinheiro(v[chave])}</span>
              </div>
              <Barra valor={v[chave] / max} />
            </div>
          </li>
        ))}
      </ol>
    </Card>
  )
}

function GraficoDias({ dias, hoje, titulo = 'Vendas por dia' }: { dias: Painel['por_dia']; hoje: string; titulo?: string }) {
  const [sel, setSel] = useState<string | null>(null)
  const max = Math.max(...dias.map((d) => d.total), 1)
  const escolhido = dias.find((d) => d.dia === sel)
  return (
    <Card titulo={titulo}>
      <div className="grafico-info">
        {escolhido ? (
          <span><b>{dataCurta(escolhido.dia)}</b> · {dinheiro(escolhido.total)} · {escolhido.qtd} {escolhido.qtd === 1 ? 'venda' : 'vendas'}</span>
        ) : (
          <span className="muted">Toque numa barra para ver o dia</span>
        )}
      </div>
      <div className="grafico" role="img" aria-label={titulo}>
        {dias.map((d) => {
          const dia = +d.dia.slice(8, 10)
          return (
            <button key={d.dia} className={cx('gbar', d.dia === hoje && 'gbar-hoje', d.dia === sel && 'gbar-sel', d.dia > hoje && 'gbar-futuro')}
              onClick={() => setSel(d.dia === sel ? null : d.dia)} aria-label={`${dataBR(d.dia)}: ${dinheiro(d.total)}`}>
              <span className="gbar-fill" style={{ height: `${Math.max(d.total ? 4 : 0, (d.total / max) * 100)}%` }} />
              <span className="gbar-rot">{dia === 1 || dia % 5 === 0 ? dia : ''}</span>
            </button>
          )
        })}
      </div>
    </Card>
  )
}

function TopProdutos({ p }: { p: Painel }) {
  const max = Math.max(...p.produtos.map((x) => x.qtd), 1)
  return (
    <Card titulo="Produtos mais vendidos">
      {p.produtos.length === 0 ? (
        <p className="muted">Nenhuma venda no período.</p>
      ) : (
        <ul className="barras-lista">
          {p.produtos.map((x) => (
            <li key={x.nome}>
              <div className="rank-linha">
                <span className="trunca">{x.nome}</span>
                <span className="muted nowrap">{x.qtd} un · {dinheiroCurto(x.total)}</span>
              </div>
              <Barra valor={x.qtd / max} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function Pagamentos({ p }: { p: Painel }) {
  const total = p.pagamentos.reduce((s, x) => s + x.total, 0) || 1
  return (
    <Card titulo="Formas de pagamento">
      {p.pagamentos.length === 0 ? (
        <p className="muted">Nenhuma venda no período.</p>
      ) : (
        <ul className="barras-lista">
          {p.pagamentos.map((x) => (
            <li key={x.forma}>
              <div className="rank-linha">
                <span className="trunca">{x.forma}</span>
                <span className="muted nowrap">{x.qtd}× · {dinheiroCurto(x.total)} · {pct(x.total / total)}</span>
              </div>
              <Barra valor={x.total / total} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function UltimasVendas({ p }: { p: Painel }) {
  return (
    <Card titulo="Últimas vendas" acao={<a className="link" href="#/vendas">Ver todas</a>}>
      {p.ultimas_vendas.length === 0 ? (
        <p className="muted">Nenhuma venda ainda.</p>
      ) : (
        <ul className="lista-simples">
          {p.ultimas_vendas.map((v) => (
            <li key={v.id}>
              <div className="ls-corpo">
                <strong className="trunca">{v.cliente_nome || 'Cliente sem cadastro'}</strong>
                <span className="muted trunca">{v.resumo}</span>
                <span className="muted mini">#{v.numero} · {dataBR(v.data, false)} {horaBR(v.criado_em)} · {v.vendedor_nome} · {v.forma_pagamento}</span>
              </div>
              <strong className="nowrap">{dinheiro(v.total)}</strong>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function ParaHoje() {
  const { admin, contadores } = useApp()
  const itens = [
    { n: contadores.lembretes, txt: contadores.lembretes === 1 ? 'mensagem pós-venda para mandar' : 'mensagens pós-venda para mandar', cor: 'alerta', ic: 'whatsapp', href: '#/lembretes' },
    ...(admin ? [{ n: contadores.aniversarios, txt: contadores.aniversarios === 1 ? 'aniversariante para dar parabéns' : 'aniversariantes para dar parabéns', cor: 'info', ic: 'bolo', href: '#/aniversarios' }] : []),
    ...(admin ? [{ n: contadores.delta_pedidos, txt: contadores.delta_pedidos === 1 ? 'pedido de guelta para aprovar' : 'pedidos de guelta para aprovar', cor: 'ok', ic: 'dinheiro', href: '#/delta' }] : []),
  ].filter((i) => i.n > 0)
  const prazo = !admin && contadores.delta_prazo != null ? contadores.delta_prazo : null
  const vencendo = !admin ? contadores.delta_vencendo || 0 : 0
  if (!itens.length && (admin || (!contadores.delta_saldo && !vencendo))) return null
  return (
    <Card titulo={<><Icone nome="sino" tam={18} /> Para hoje</>} className="card-alertas">
      <div className="alertas">
        {itens.map((i) => (
          <a key={i.txt} href={i.href} className={`alerta alerta-${i.cor}`}>
            <Icone nome={i.ic} tam={18} />
            <b>{i.n}</b>
            <span>{i.txt}</span>
          </a>
        ))}
        {!admin && contadores.delta_saldo > 0 && (
          <a href="#/delta" className={`alerta alerta-${prazo != null && prazo <= 0 ? 'perigo' : prazo != null && prazo <= 5 ? 'alerta' : 'neutro'}`}>
            <Icone nome="dinheiro" tam={18} />
            <b>{dinheiro(contadores.delta_saldo)}</b>
            <span>
              de guelta acumulada
              {prazo != null && (prazo < 0 ? ` · prazo para solicitar venceu há ${-prazo} ${-prazo === 1 ? 'dia' : 'dias'}`
                : prazo === 0 ? ' · hoje é o último dia para solicitar'
                  : ` · faltam ${prazo} ${prazo === 1 ? 'dia' : 'dias'} para solicitar`)}
            </span>
          </a>
        )}
        {vencendo > 0 && (
          <a href="#/delta" className="alerta alerta-alerta">
            <Icone nome="alerta" tam={18} />
            <b>{vencendo}</b>
            <span>{vencendo === 1 ? 'venda no Pix sai da guelta em até 7 dias — lance já' : 'vendas no Pix saem da guelta em até 7 dias — lance já'}</span>
          </a>
        )}
      </div>
    </Card>
  )
}

function AlertasAjustes({ ajustes, hoje }: { ajustes: Ajuste[]; hoje: string }) {
  const retirar = ajustes.filter((a) => a.status === 'alfaiate' && diffDias(a.data_alfaiate, hoje) <= 0)
  const avisar = ajustes.filter((a) => a.status === 'pronto' && !a.avisado_em)
  const atrasados = ajustes.filter((a) => a.status !== 'pronto' && diffDias(a.data_cliente, hoje) < 0)
  const enviar = ajustes.filter((a) => a.status === 'aguardando')
  const proximos = ajustes.filter((a) => a.status !== 'pronto' && diffDias(a.data_cliente, hoje) >= 0 && diffDias(a.data_cliente, hoje) <= 3)
  if (!ajustes.length) return null
  const itens = [
    { n: atrasados.length, txt: 'atrasado(s) para o cliente', cor: 'perigo', ic: 'alerta' },
    { n: retirar.length, txt: 'para pegar no alfaiate hoje', cor: 'alerta', ic: 'tesoura' },
    { n: avisar.length, txt: 'pronto(s) — avisar cliente', cor: 'ok', ic: 'whatsapp' },
    { n: proximos.length, txt: 'entrega(s) nos próximos 3 dias', cor: 'info', ic: 'calendario' },
    { n: enviar.length, txt: 'aguardando envio ao alfaiate', cor: 'neutro', ic: 'relogio' },
  ].filter((i) => i.n > 0)
  return (
    <Card titulo={<><Icone nome="tesoura" tam={18} /> Alfaiataria</>} acao={<a className="link" href="#/ajustes">Abrir</a>} className="card-alertas">
      {itens.length === 0 ? (
        <p className="muted">{ajustes.length} ajuste(s) em andamento, nada urgente.</p>
      ) : (
        <div className="alertas">
          {itens.map((i) => (
            <a key={i.txt} href="#/ajustes" className={`alerta alerta-${i.cor}`}>
              <Icone nome={i.ic} tam={18} />
              <b>{i.n}</b>
              <span>{i.txt}</span>
            </a>
          ))}
        </div>
      )}
    </Card>
  )
}


import { useEffect, useRef, useState } from 'react'
import { rpc } from '../lib/api'
import { useApp, useDados, useToast } from '../lib/store'
import { dataBR, dataCurta, dataHoraBR, diffDias, dinheiro, hojeSP, horaBR, lerDinheiro, primeiroNome, somarDias } from '../lib/format'
import { abrirBase64, prepararAnexo, type Anexo } from '../lib/imagem'
import type { DeltaAdmin as TDeltaAdmin, DeltaLanc, DeltaPainel, DeltaSol } from '../lib/types'
import { Botao, Cabecalho, Campo, Card, Carregando, Erro, Folha, Selo, Stat, Vazio, cx, useConfirmar } from '../components/ui'
import { Icone } from '../components/Icone'

const STATUS_SOL: Record<DeltaSol['status'], { rotulo: string; cor: string }> = {
  pendente: { rotulo: 'Aguardando', cor: 'alerta' },
  pago: { rotulo: 'Pago', cor: 'ok' },
  recusado: { rotulo: 'Recusada', cor: 'perigo' },
  cancelado: { rotulo: 'Cancelada', cor: 'muted' },
}
const pctTxt = (n: number) => `${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
const periodo = (de: string | null, ate: string | null) => (!de ? '—' : de === ate ? dataBR(de) : `${dataBR(de)} a ${dataBR(ate)}`)

export function Delta() {
  const { admin } = useApp()
  const [ver, setVer] = useState<string | null>(null)
  if (!admin) return <PainelVendedor />
  if (ver) return <PainelVendedor vendedorId={ver} voltar={() => setVer(null)} />
  return <PainelAdmin abrirVendedor={setVer} />
}

// =====================================================================  VENDEDOR
function PainelVendedor({ vendedorId, voltar }: { vendedorId?: string; voltar?: () => void }) {
  const { admin, recarregarContadores } = useApp()
  const toast = useToast()
  const confirmar = useConfirmar()
  const [novo, setNovo] = useState<string | null | false>(false) // string = venda_id, null = manual/escolher
  const [solicitar, setSolicitar] = useState(false)
  const [verSol, setVerSol] = useState<string | null>(null)
  const { dados: p, erro, carregando, recarregar } = useDados(
    () => rpc<DeltaPainel>('delta_painel', { p_vendedor_id: vendedorId ?? null }), [vendedorId], { intervalo: 120000 },
  )
  const atualizar = () => {
    recarregar(true)
    recarregarContadores()
  }

  async function excluir(l: DeltaLanc) {
    const ok = await confirmar({ titulo: 'Apagar este lançamento?', texto: `${dinheiro(l.valor_delta)} da venda de ${dinheiro(l.valor_venda)} (${dataBR(l.data_venda)}). As fotos também serão apagadas.`, ok: 'Apagar', perigo: true })
    if (!ok) return
    try {
      await rpc('delta_excluir', { p_id: l.id })
      toast('Lançamento apagado')
      atualizar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    }
  }
  async function cancelarSol(s: DeltaSol) {
    const ok = await confirmar({ titulo: 'Cancelar a solicitação?', texto: 'Os lançamentos voltam para o saldo acumulado e você pode solicitar de novo depois.', ok: 'Cancelar solicitação', perigo: true })
    if (!ok) return
    try {
      await rpc('delta_cancelar_solicitacao', { p_id: s.id })
      toast('Solicitação cancelada')
      atualizar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    }
  }

  const titulo = vendedorId && p ? `Guelta · ${p.vendedor.nome}` : 'Minha guelta'
  const janela = p?.janela_dias || 60
  return (
    <div className="pagina">
      <Cabecalho titulo={titulo} voltar={voltar}
        sub={p ? `${pctTxt(p.pct)} das vendas no ${p.formas.join(' / ')} no preço de tabela (sem desconto)` : undefined} />
      {carregando && !p ? <Carregando /> : erro && !p ? <Erro msg={erro} tentar={() => recarregar()} /> : p && (
        <>
          <Card className="delta-saldo">
            <span className="stat-rot">Guelta acumulada</span>
            <strong className="valor-g">{dinheiro(p.saldo.valor)}</strong>
            <span className="muted">
              {p.saldo.qtd === 0 ? 'Nenhuma venda lançada ainda' : <>{p.saldo.qtd} {p.saldo.qtd === 1 ? 'venda' : 'vendas'} · {dinheiro(p.saldo.vendas)} vendidos · {periodo(p.saldo.desde, p.saldo.ate)}</>}
            </span>
            <div className="linha-btns">
              <Botao icone="plus" onClick={() => setNovo(null)}>Lançar venda</Botao>
              {!vendedorId && (
                <Botao variante="primario" icone="dinheiro" disabled={!p.saldo.qtd || !!p.pendente} onClick={() => setSolicitar(true)}>Solicitar guelta</Botao>
              )}
            </div>
            {!vendedorId && p.pendente && <p className="muted mini">Você já tem uma solicitação aguardando. O que lançar agora entra na próxima.</p>}
          </Card>

          {!p.pendente && p.prazo && <AvisoPrazo prazo={p.prazo} proprio={!vendedorId} solicitar={() => setSolicitar(true)} />}

          {p.elegiveis.length > 0 && (
            <div className="alerta alerta-info">
              <Icone nome="alerta" />
              <div>
                <b>{p.elegiveis.length} {p.elegiveis.length === 1 ? 'venda' : 'vendas'} no {p.formas.join('/')} ainda sem lançamento</b>
                <p className="mini">Lance em até {janela} dias depois da venda — depois disso ela sai desta lista.</p>
                <div className="elegiveis">
                  {[...p.elegiveis].sort((a, b) => a.data.localeCompare(b.data)).slice(0, 6).map((v) => {
                    const resta = diffDias(somarDias(v.data, janela), hojeSP())
                    return (
                      <button key={v.id} type="button" className={cx('eleg', resta <= 7 && 'eleg-vence')} onClick={() => setNovo(v.id)}>
                        <span>#{v.numero} · {dataCurta(v.data)}{v.cliente_nome ? ` · ${primeiroNome(v.cliente_nome)}` : ''}
                          {resta <= 10 && <small className="eleg-prazo">{resta <= 0 ? 'último dia' : `sai em ${resta} ${resta === 1 ? 'dia' : 'dias'}`}</small>}</span>
                        <b>{dinheiro(v.total)}</b>
                      </button>
                    )
                  })}
                </div>
                {p.elegiveis.length > 6 && <button className="link mini" onClick={() => setNovo(null)}>Ver todas</button>}
              </div>
            </div>
          )}

          {p.pendente && (
            <Card className="delta-pend" titulo={<>Solicitação #{p.pendente.numero} <Selo cor="alerta">Aguardando o ADM</Selo></>}>
              <div className="grade-3">
                <Stat rotulo="Valor" valor={dinheiro(p.pendente.valor_solicitado)} />
                <Stat rotulo="Vendas" valor={p.pendente.qtd} />
                <Stat rotulo="Enviada" valor={dataCurta(p.pendente.criado_em.slice(0, 10))} sub={horaBR(p.pendente.criado_em)} />
              </div>
              <p className="muted mini">Período: {periodo(p.pendente.periodo_de, p.pendente.periodo_ate)}</p>
              {p.pendente.lancamentos && <ListaLanc itens={p.pendente.lancamentos} />}
              {(!vendedorId || admin) && <Botao tam="p" variante="fantasma" onClick={() => cancelarSol(p.pendente!)}>Cancelar solicitação</Botao>}
            </Card>
          )}

          <Card titulo={`Lançamentos acumulando (${p.lancamentos.length})`}>
            {p.lancamentos.length === 0 ? (
              <p className="muted">Lance aqui cada venda no {p.formas.join("/")} no preço de tabela, sem desconto: escolha a venda, anexe a foto do comprovante e da boleta. O valor da guelta é calculado sozinho.</p>
            ) : (
              <ListaLanc itens={p.lancamentos} onExcluir={excluir} />
            )}
          </Card>

          {p.recusados.length > 0 && (
            <Card titulo="Recusados recentemente">
              <ListaLanc itens={p.recusados} />
            </Card>
          )}

          <Card titulo="Histórico de pagamentos" acao={<span className="muted mini">Pago em {hojeSP().slice(0, 4)}: <b>{dinheiro(p.pago_ano)}</b></span>}>
            {p.historico.length === 0 ? <p className="muted">Nenhuma solicitação ainda.</p> : (
              <div className="lista-simples">
                {p.historico.map((s) => <LinhaSol key={s.id} s={s} onClick={() => setVerSol(s.id)} />)}
              </div>
            )}
          </Card>

          {novo !== false && (
            <NovoLancamento painel={p} vendaInicial={novo} vendedorId={vendedorId} fechar={() => setNovo(false)} aoSalvar={atualizar} />
          )}
          {solicitar && <Solicitar p={p} fechar={() => setSolicitar(false)} aoSalvar={atualizar} />}
          {verSol && <DetalheSol id={verSol} fechar={() => setVerSol(null)} />}
        </>
      )}
    </div>
  )
}

function LinhaSol({ s, onClick, comVendedor }: { s: DeltaSol; onClick: () => void; comVendedor?: boolean }) {
  const st = STATUS_SOL[s.status]
  return (
    <button type="button" className="linha-sol" onClick={onClick}>
      <div className="trunca">
        <strong>{comVendedor ? s.vendedor_nome : `#${s.numero}`} · {dinheiro(s.status === 'pago' ? s.valor_pago : s.valor_solicitado)}</strong>
        <span className="muted mini">
          {s.qtd} {s.qtd === 1 ? 'venda' : 'vendas'} · {periodo(s.periodo_de, s.periodo_ate)}
          {s.decidido_em ? ` · ${s.status === 'pago' ? 'pago' : 'decidido'} em ${dataBR(s.decidido_em.slice(0, 10))}` : ''}
        </span>
        {s.status === 'pago' && s.valor_pago !== null && s.valor_pago < s.valor_solicitado && (
          <span className="muted mini">Solicitado {dinheiro(s.valor_solicitado)} · parte recusada</span>
        )}
      </div>
      <Selo cor={st.cor}>{st.rotulo}</Selo>
    </button>
  )
}

/** Aviso do prazo para pedir a guelta (conta do primeiro lançamento acumulado). */
function AvisoPrazo({ prazo, proprio, solicitar }: { prazo: NonNullable<DeltaPainel['prazo']>; proprio: boolean; solicitar: () => void }) {
  const d = prazo.dias
  const cor = d <= 0 ? 'perigo' : d <= 5 ? 'alerta' : 'info'
  const usado = Math.min(100, Math.max(0, Math.round(((prazo.prazo_dias - d) / prazo.prazo_dias) * 100)))
  return (
    <div className={`alerta alerta-${cor} prazo-guelta`}>
      <Icone nome={d <= 5 ? 'alerta' : 'relogio'} />
      <div>
        <b>
          {d < 0 ? `Prazo para solicitar venceu há ${-d} ${-d === 1 ? 'dia' : 'dias'}`
            : d === 0 ? 'Hoje é o último dia para solicitar a guelta'
              : `Faltam ${d} ${d === 1 ? 'dia' : 'dias'} para solicitar a guelta`}
        </b>
        <p className="mini">
          {proprio ? 'Solicite' : 'O vendedor deve solicitar'} até <b>{dataBR(prazo.limite)}</b> ({prazo.prazo_dias} dias desde o primeiro lançamento, em {dataBR(prazo.desde)}).
        </p>
        <div className="prazo-barra"><span style={{ width: `${usado}%` }} /></div>
        {proprio && d <= 5 && <Botao tam="p" variante="primario" icone="dinheiro" onClick={solicitar}>Solicitar agora</Botao>}
      </div>
    </div>
  )
}

function FotosApagar({ data }: { data: string }) {
  const d = diffDias(data, hojeSP())
  return (
    <span className={cx('mini', d <= 3 ? 'alerta-txt' : 'muted')}>
      {d <= 0 ? 'Fotos serão apagadas hoje' : `Fotos apagadas em ${d} ${d === 1 ? 'dia' : 'dias'} (${dataCurta(data)})`}
    </span>
  )
}

function ListaLanc({ itens, onExcluir, recusar, setRecusar }: {
  itens: DeltaLanc[]
  onExcluir?: (l: DeltaLanc) => void
  recusar?: Record<string, string>
  setRecusar?: (id: string, motivo: string | null) => void
}) {
  const [fotos, setFotos] = useState<DeltaLanc | null>(null)
  return (
    <div className="lancs">
      {itens.map((l) => {
        const rec = recusar && l.id in recusar
        return (
          <div key={l.id} className={cx('lanc', (rec || l.status === 'recusado') && 'lanc-rec')}>
            <div className="lanc-topo">
              <div className="trunca">
                <strong>{dataCurta(l.data_venda)} · {l.cliente_nome || 'Cliente não informado'}</strong>
                <span className="muted mini">
                  {l.venda_numero ? `Venda #${l.venda_numero}${l.forma_pagamento ? ` · ${l.forma_pagamento}` : ''}` : <b className="alerta-txt">Lançado à mão (sem venda no sistema)</b>}
                  {' · '}{dinheiro(l.valor_venda)} × {pctTxt(l.pct)}
                </span>
              </div>
              <b className="lanc-valor">{dinheiro(l.valor_delta)}</b>
            </div>
            {l.obs && <p className="mini obs">“{l.obs}”</p>}
            {l.status === 'recusado' && l.motivo_recusa && <p className="mini perigo-txt">Recusado: {l.motivo_recusa}</p>}
            <div className="lanc-acoes">
              {l.arquivos.length > 0 ? (
                <>
                  <Botao tam="p" variante="fantasma" icone="imagem" onClick={() => setFotos(l)}>Ver fotos ({l.arquivos.length})</Botao>
                  {l.fotos_apagar_em && <FotosApagar data={l.fotos_apagar_em} />}
                </>
              ) : (
                <span className="muted mini">{l.fotos_apagadas_em ? `Fotos apagadas em ${dataBR(l.fotos_apagadas_em.slice(0, 10))} (limpeza automática)` : 'Sem fotos'}</span>
              )}
              {onExcluir && l.status === 'acumulando' && <Botao tam="p" variante="fantasma" icone="lixo" onClick={() => onExcluir(l)} aria-label="Apagar lançamento" />}
              {setRecusar && (
                rec ? <Botao tam="p" variante="fantasma" onClick={() => setRecusar(l.id, null)}>Manter</Botao>
                  : <Botao tam="p" variante="fantasma" onClick={() => setRecusar(l.id, '')}>Recusar este</Botao>
              )}
            </div>
            {rec && setRecusar && (
              <input className="input-p" placeholder="Motivo da recusa (o vendedor vê)" value={recusar![l.id]} maxLength={200}
                onChange={(e) => setRecusar(l.id, e.target.value)} />
            )}
          </div>
        )
      })}
      {fotos && <VerFotos l={fotos} fechar={() => setFotos(null)} />}
    </div>
  )
}

function VerFotos({ l, fechar }: { l: DeltaLanc; fechar: () => void }) {
  const toast = useToast()
  const [arqs, setArqs] = useState<Record<string, { mime: string; nome: string; base64: string } | 'erro'>>({})
  useEffect(() => {
    l.arquivos.forEach(async (a) => {
      try {
        const r = await rpc<{ mime: string; nome: string; base64: string }>('delta_arquivo', { p_lancamento_id: l.id, p_tipo: a.tipo })
        setArqs((x) => ({ ...x, [a.tipo]: r }))
      } catch (e) {
        setArqs((x) => ({ ...x, [a.tipo]: 'erro' }))
        toast((e as Error).message, 'erro')
      }
    })
  }, [l, toast])
  return (
    <Folha aberta larga fechar={fechar} titulo={`Fotos · ${dataBR(l.data_venda)} · ${dinheiro(l.valor_venda)}`}>
      <div className="fotos-grade">
        {(['comprovante', 'boleta'] as const).map((t) => {
          const a = arqs[t]
          const existe = l.arquivos.some((x) => x.tipo === t)
          return (
            <figure key={t} className="foto">
              <figcaption>{t === 'comprovante' ? 'Comprovante do Pix' : 'Boleta'}</figcaption>
              {!existe ? <p className="muted">Não enviado</p> : !a ? <Carregando texto="Abrindo…" /> : a === 'erro' ? <p className="muted">Não disponível</p> : a.mime === 'application/pdf' ? (
                <Botao icone="download" onClick={() => abrirBase64(a.mime, a.base64, a.nome)}>Abrir PDF</Botao>
              ) : (
                <a href={`data:${a.mime};base64,${a.base64}`} target="_blank" rel="noopener noreferrer" onClick={(e) => { e.preventDefault(); abrirBase64(a.mime, a.base64, a.nome) }}>
                  <img src={`data:${a.mime};base64,${a.base64}`} alt={t} />
                </a>
              )}
            </figure>
          )
        })}
      </div>
      <p className="muted mini">Toque na foto para abrir em tamanho real.</p>
    </Folha>
  )
}

// ---------------------------------------------------------------- Lançar venda na guelta
function SlotFoto({ rotulo, dica, valor, onChange }: { rotulo: string; dica: string; valor: Anexo | null; onChange: (a: Anexo | null) => void }) {
  const toast = useToast()
  const ref = useRef<HTMLInputElement>(null)
  const [lendo, setLendo] = useState(false)
  async function escolher(f: File | undefined) {
    if (!f) return
    setLendo(true)
    try {
      onChange(await prepararAnexo(f))
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setLendo(false)
      if (ref.current) ref.current.value = ''
    }
  }
  return (
    <div className={cx('slot', valor && 'slot-ok')}>
      <input ref={ref} type="file" accept="image/*,application/pdf" hidden onChange={(e) => escolher(e.target.files?.[0])} />
      {valor ? (
        <>
          {valor.mime === 'application/pdf' ? <div className="slot-pdf"><Icone nome="recibo" tam={28} /><span>PDF</span></div> : <img src={valor.previa} alt={rotulo} />}
          <div className="slot-info">
            <strong>{rotulo}</strong>
            <span className="muted mini">{Math.round(valor.tamanho / 1024)} KB</span>
            <div className="linha-btns-p">
              <button type="button" className="link mini" onClick={() => ref.current?.click()}>Trocar</button>
              <button type="button" className="link mini perigo-txt" onClick={() => onChange(null)}>Remover</button>
            </div>
          </div>
        </>
      ) : (
        <button type="button" className="slot-vazio" onClick={() => ref.current?.click()} disabled={lendo}>
          {lendo ? <span className="spin" /> : <Icone nome="camera" tam={26} />}
          <strong>{rotulo}</strong>
          <span className="muted mini">{dica}</span>
        </button>
      )}
    </div>
  )
}

function NovoLancamento({ painel: p, vendaInicial, vendedorId, fechar, aoSalvar }: {
  painel: DeltaPainel; vendaInicial: string | null; vendedorId?: string; fechar: () => void; aoSalvar: () => void
}) {
  const toast = useToast()
  const hoje = hojeSP()
  const [vendaId, setVendaId] = useState<string | null>(vendaInicial ?? (p.elegiveis[0]?.id || null))
  const [manual, setManual] = useState(p.elegiveis.length === 0)
  const [valor, setValor] = useState('')
  const [data, setData] = useState(hoje)
  const [cliente, setCliente] = useState('')
  const [obs, setObs] = useState('')
  const [comp, setComp] = useState<Anexo | null>(null)
  const [boleta, setBoleta] = useState<Anexo | null>(null)
  const [salvando, setSalvando] = useState(false)

  const venda = !manual ? p.elegiveis.find((v) => v.id === vendaId) : undefined
  const base = manual ? lerDinheiro(valor) || 0 : venda?.total || 0
  const guelta = Math.round(base * p.pct) / 100

  async function salvar() {
    if (!manual && !venda) return toast('Escolha a venda', 'erro')
    if (manual && !(base > 0)) return toast('Informe o valor da venda', 'erro')
    if (manual && !data) return toast('Informe a data da venda', 'erro')
    if (!comp) return toast('Anexe a foto do comprovante', 'erro')
    if (!boleta) return toast('Anexe a foto da boleta', 'erro')
    setSalvando(true)
    try {
      await rpc('delta_salvar', {
        p_dados: {
          ...(manual ? { valor_venda: base, data_venda: data, cliente_nome: cliente } : { venda_id: venda!.id }),
          obs,
          vendedor_id: vendedorId ?? null,
          comprovante: { mime: comp.mime, nome: comp.nome, base64: comp.base64 },
          boleta: { mime: boleta.mime, nome: boleta.nome, base64: boleta.base64 },
        },
      })
      toast(`Lançado! +${dinheiro(guelta)} na guelta`)
      fechar()
      aoSalvar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Folha aberta fechar={fechar} titulo="Lançar venda na guelta"
      rodape={
        <Botao variante="primario" bloco tam="g" carregando={salvando} onClick={salvar}>
          {base > 0 ? `Lançar · +${dinheiro(guelta)}` : 'Lançar'}
        </Botao>
      }>
      {!manual ? (
        <Campo rotulo="Qual venda?" dica={`Vendas suas no ${p.formas.join("/")} no preço de tabela, dos últimos 60 dias`}>
          <div className="lista-escolha">
            {p.elegiveis.map((v) => (
              <button key={v.id} type="button" className={cx('escolha', v.id === vendaId && 'on')} onClick={() => setVendaId(v.id)}>
                <span className="escolha-txt">
                  <strong>#{v.numero} · {dataBR(v.data)} · {horaBR(v.criado_em)}</strong>
                  <span className="muted mini trunca">{v.cliente_nome || 'Sem cliente'}{v.resumo ? ` · ${v.resumo}` : ''}</span>
                </span>
                <b>{dinheiro(v.total)}</b>
              </button>
            ))}
          </div>
          <button type="button" className="link mini" onClick={() => setManual(true)}>A venda não está na lista</button>
        </Campo>
      ) : (
        <>
          {p.elegiveis.length > 0 && <button type="button" className="link mini" onClick={() => setManual(false)}>← Escolher da lista de vendas</button>}
          <p className="muted mini">Lançamento à mão fica marcado para o ADM conferir com atenção.</p>
          <div className="grade-2">
            <Campo rotulo="Valor da venda">
              <div className="input-prefixo"><span>R$</span><input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" /></div>
            </Campo>
            <Campo rotulo="Data">
              <input type="date" value={data} max={hoje} min={somarDias(hoje, -365)} onChange={(e) => setData(e.target.value)} />
            </Campo>
          </div>
          <Campo rotulo="Cliente" opcional>
            <input value={cliente} onChange={(e) => setCliente(e.target.value)} maxLength={80} />
          </Campo>
        </>
      )}

      <div className="grade-2 slots">
        <SlotFoto rotulo="Comprovante" dica="Print ou foto do Pix" valor={comp} onChange={setComp} />
        <SlotFoto rotulo="Boleta" dica="Foto da boleta da venda" valor={boleta} onChange={setBoleta} />
      </div>
      <Campo rotulo="Observação" opcional>
        <input value={obs} onChange={(e) => setObs(e.target.value)} maxLength={300} />
      </Campo>
      {base > 0 && (
        <div className="calc-delta">
          <span>{dinheiro(base)} × {pctTxt(p.pct)}</span>
          <b>= {dinheiro(guelta)}</b>
        </div>
      )}
    </Folha>
  )
}

function Solicitar({ p, fechar, aoSalvar }: { p: DeltaPainel; fechar: () => void; aoSalvar: () => void }) {
  const toast = useToast()
  const [obs, setObs] = useState('')
  const [salvando, setSalvando] = useState(false)
  async function enviar() {
    setSalvando(true)
    try {
      await rpc('delta_solicitar', { p_obs: obs })
      toast('Solicitação enviada ao ADM')
      fechar()
      aoSalvar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }
  return (
    <Folha aberta fechar={fechar} titulo="Solicitar guelta"
      rodape={<Botao variante="primario" bloco tam="g" carregando={salvando} onClick={enviar}>Enviar solicitação de {dinheiro(p.saldo.valor)}</Botao>}>
      <div className="grade-3">
        <Stat destaque rotulo="Valor" valor={dinheiro(p.saldo.valor)} />
        <Stat rotulo="Vendas" valor={p.saldo.qtd} />
        <Stat rotulo="Vendido" valor={dinheiro(p.saldo.vendas)} />
      </div>
      <p className="muted mini">Período: {periodo(p.saldo.desde, p.saldo.ate)}. O ADM confere as fotos e autoriza o pagamento; depois disso o saldo volta a zero.</p>
      <Campo rotulo="Recado para o ADM" opcional>
        <input value={obs} onChange={(e) => setObs(e.target.value)} maxLength={300} placeholder="Ex.: pode ser no Pix de sempre" />
      </Campo>
    </Folha>
  )
}

function DetalheSol({ id, fechar, onDecidir }: { id: string; fechar: () => void; onDecidir?: () => void }) {
  const { admin, recarregarContadores } = useApp()
  const toast = useToast()
  const confirmar = useConfirmar()
  const { dados: s, erro, carregando, recarregar } = useDados(() => rpc<DeltaSol>('delta_solicitacao', { p_id: id }), [id])
  const [recusar, setRecusarMap] = useState<Record<string, string>>({})
  const [obs, setObs] = useState('')
  const [salvando, setSalvando] = useState(false)
  const setRecusar = (lid: string, motivo: string | null) =>
    setRecusarMap((m) => {
      const n = { ...m }
      if (motivo === null) delete n[lid]
      else n[lid] = motivo
      return n
    })

  const lancs = s?.lancamentos || []
  const aprovados = lancs.filter((l) => !(l.id in recusar))
  const totalAprov = aprovados.reduce((t, l) => t + Number(l.valor_delta), 0)
  const vendasAprov = aprovados.reduce((t, l) => t + Number(l.valor_venda), 0)
  const manuais = lancs.filter((l) => !l.venda_id).length
  const decidir = admin && s?.status === 'pendente' && !!onDecidir

  async function aprovar() {
    if (!s) return
    if (aprovados.length === 0) return toast('Todos estão marcados como recusados. Use “Recusar solicitação”.', 'erro')
    const ok = await confirmar({
      titulo: `Autorizar pagamento de ${dinheiro(totalAprov)}?`,
      texto: <>Para <b>{s.vendedor_nome}</b> · {aprovados.length} {aprovados.length === 1 ? 'venda' : 'vendas'}{Object.keys(recusar).length ? ` · ${Object.keys(recusar).length} recusada(s)` : ''}. Depois de autorizar, o saldo dele zera.</>,
      ok: 'Autorizar pagamento',
    })
    if (!ok) return
    setSalvando(true)
    try {
      await rpc('delta_decidir', { p_id: s.id, p_aprovar: true, p_recusar: Object.entries(recusar).map(([lid, motivo]) => ({ id: lid, motivo })), p_obs: obs })
      toast('Pagamento autorizado')
      recarregarContadores()
      onDecidir?.()
      fechar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }
  async function recusarTudo() {
    if (!s) return
    const r = await confirmar({ titulo: 'Recusar a solicitação inteira?', texto: 'Os lançamentos voltam para o saldo acumulado do vendedor (ele pode corrigir e pedir de novo).', ok: 'Recusar solicitação', perigo: true, pedirMotivo: 'Motivo (o vendedor vê)' })
    if (!r) return
    setSalvando(true)
    try {
      await rpc('delta_decidir', { p_id: s.id, p_aprovar: false, p_recusar: [], p_obs: r.motivo || obs })
      toast('Solicitação recusada')
      recarregarContadores()
      onDecidir?.()
      fechar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Folha aberta larga fechar={fechar} titulo={s ? `Guelta #${s.numero} · ${s.vendedor_nome}` : 'Solicitação'}
      rodape={decidir && (
        <div className="linha-btns linha-btns-dec">
          <Botao variante="perigo" onClick={recusarTudo} disabled={salvando}>Recusar</Botao>
          <Botao variante="primario" icone="check" carregando={salvando} onClick={aprovar}>Autorizar {dinheiro(totalAprov)}</Botao>
        </div>
      )}>
      {carregando && !s ? <Carregando /> : erro && !s ? <Erro msg={erro} tentar={() => recarregar()} /> : s && (
        <>
          <div className="sol-cab">
            <Selo cor={STATUS_SOL[s.status].cor}>{STATUS_SOL[s.status].rotulo}</Selo>
            <span className="muted mini">Pedido em {dataHoraBR(s.criado_em)}{s.decidido_em ? ` · decidido em ${dataHoraBR(s.decidido_em)}${s.decidido_por_nome ? ` por ${s.decidido_por_nome}` : ''}` : ''}</span>
          </div>
          {s.obs_vendedor && <p className="obs">Recado do vendedor: “{s.obs_vendedor}”</p>}
          {s.obs_admin && <p className="obs">Observação do ADM: “{s.obs_admin}”</p>}

          <div className="calc-tabela">
            <div><span>Período</span><b>{periodo(s.periodo_de, s.periodo_ate)}</b></div>
            <div><span>Vendas</span><b>{decidir ? `${aprovados.length} de ${lancs.length}` : s.qtd}</b></div>
            <div><span>Total vendido</span><b>{dinheiro(decidir ? vendasAprov : lancs.reduce((t, l) => t + Number(l.valor_venda), 0))}</b></div>
            <div><span>Percentual</span><b>{lancs[0] ? pctTxt(lancs[0].pct) : '—'}</b></div>
            <div className="calc-total"><span>{s.status === 'pago' ? 'Pago' : decidir ? 'A pagar' : 'Solicitado'}</span><b>{dinheiro(decidir ? totalAprov : s.status === 'pago' ? s.valor_pago : s.valor_solicitado)}</b></div>
          </div>
          {manuais > 0 && <div className="alerta alerta-alerta"><Icone nome="alerta" /><span>{manuais} {manuais === 1 ? 'lançamento foi feito' : 'lançamentos foram feitos'} à mão, sem venda registrada no sistema. Confira com atenção.</span></div>}

          <ListaLanc itens={lancs} recusar={decidir ? recusar : undefined} setRecusar={decidir ? setRecusar : undefined} />

          {decidir && (
            <Campo rotulo="Observação para o vendedor" opcional>
              <input value={obs} onChange={(e) => setObs(e.target.value)} maxLength={300} placeholder="Ex.: pago via Pix em 05/12" />
            </Campo>
          )}
        </>
      )}
    </Folha>
  )
}

// =====================================================================  ADMIN
function PainelAdmin({ abrirVendedor }: { abrirVendedor: (id: string) => void }) {
  const { admin } = useApp()
  const [abrir, setAbrir] = useState<string | null>(null)
  const { dados: d, erro, carregando, recarregar } = useDados(() => rpc<TDeltaAdmin>('delta_admin'), [], { intervalo: 90000 })
  const totalAcum = d?.vendedores.reduce((t, v) => t + Number(v.acumulado), 0) || 0
  const pagoMes = d?.vendedores.reduce((t, v) => t + Number(v.pago_mes), 0) || 0
  const pagoAno = d?.vendedores.reduce((t, v) => t + Number(v.pago_ano), 0) || 0

  return (
    <div className="pagina">
      <Cabecalho titulo="Guelta" sub={d ? `${pctTxt(d.pct)} das vendas no ${d.formas.join(" / ")} no preço de tabela` : 'Comissão dos vendedores'}
        acao={admin && <a className="btn btn-fantasma btn-p" href="#/config"><Icone nome="config" tam={16} /><span className="btn-txt">Regras</span></a>} />
      {carregando && !d ? <Carregando /> : erro && !d ? <Erro msg={erro} tentar={() => recarregar()} /> : d && (
        <>
          {d.pendentes.length > 0 ? (
            <Card titulo={<>Solicitações para aprovar <b className="badge badge-inline">{d.pendentes.length}</b></>}>
              <div className="lista-simples">
                {d.pendentes.map((s) => (
                  <button key={s.id} type="button" className="linha-sol linha-sol-pend" onClick={() => setAbrir(s.id)}>
                    <div className="trunca">
                      <strong>{s.vendedor_nome} solicitou {dinheiro(s.valor_solicitado)}</strong>
                      <span className="muted mini">{s.qtd} {s.qtd === 1 ? 'venda' : 'vendas'} · {periodo(s.periodo_de, s.periodo_ate)} · pedido {dataHoraBR(s.criado_em)}</span>
                    </div>
                    <span className="btn btn-primario btn-p"><span className="btn-txt">Analisar</span></span>
                  </button>
                ))}
              </div>
            </Card>
          ) : (
            <div className="alerta alerta-ok"><Icone nome="check" /><span>Nenhuma solicitação de guelta aguardando.</span></div>
          )}

          <div className="grade-3">
            <Stat rotulo="Acumulando" valor={dinheiro(totalAcum)} sub="ainda não solicitado" />
            <Stat rotulo="Pago no mês" valor={dinheiro(pagoMes)} />
            <Stat rotulo="Pago no ano" valor={dinheiro(pagoAno)} />
          </div>

          <Card titulo="Por vendedor">
            {d.vendedores.length === 0 ? <p className="muted">Nenhum vendedor.</p> : (
              <div className="lista-simples">
                {d.vendedores.map((v) => (
                  <button key={v.id} type="button" className="linha-sol" onClick={() => abrirVendedor(v.id)}>
                    <div className="trunca">
                      <strong>{v.nome}{!v.ativo && <span className="muted"> (inativo)</span>}</strong>
                      <span className="muted mini">
                        Acumulado {dinheiro(v.acumulado)} ({v.qtd}) · pago no mês {dinheiro(v.pago_mes)} · no ano {dinheiro(v.pago_ano)}
                      </span>
                    </div>
                    {v.pendente ? <Selo cor="alerta">Pediu {dinheiro(v.pendente.valor_solicitado)}</Selo> : <Icone nome="direita" />}
                  </button>
                ))}
              </div>
            )}
          </Card>

          <Card titulo="Últimas decisões">
            {d.historico.length === 0 ? <p className="muted">Nada decidido ainda.</p> : (
              <div className="lista-simples">
                {d.historico.map((s) => <LinhaSol key={s.id} s={s} comVendedor onClick={() => setAbrir(s.id)} />)}
              </div>
            )}
          </Card>
          {d.pendentes.length === 0 && d.vendedores.every((v) => !v.qtd) && d.historico.length === 0 && (
            <Vazio icone="dinheiro" titulo="Ainda sem guelta" texto="Cada vendedor lança as vendas no Pix no preço de tabela com a foto do comprovante e da boleta. Quando pedir o pagamento, aparece aqui." />
          )}
          {abrir && <DetalheSol id={abrir} fechar={() => setAbrir(null)} onDecidir={() => recarregar(true)} />}
        </>
      )}
    </div>
  )
}

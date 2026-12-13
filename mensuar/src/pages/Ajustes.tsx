import { useState } from 'react'
import { rpc } from '../lib/api'
import { useApp, useDados, useToast } from '../lib/store'
import { dataBR, dataCurta, dataHoraBR, diffDias, foneBR, relativo, somarDias } from '../lib/format'
import { STATUS_AJUSTE } from '../lib/constantes'
import { linkWhatsApp, msgAjustePronto } from '../lib/whatsapp'
import type { Ajuste, Cliente, StatusAjuste } from '../lib/types'
import { Botao, Cabecalho, Card, Carregando, Erro, Folha, LinkWhats, Segmentos, Selo, Vazio, cx, useConfirmar } from '../components/ui'
import { Icone } from '../components/Icone'
import { MedidasCliente } from '../components/Medidas'
import { BuscaCliente, FormAjuste } from './NovaVenda'

type Filtro = 'abertos' | 'entregue' | 'cancelado'
type Grupo = { k: string; titulo: string; curto: string; ic: string; cor: string; dica: string; itens: Ajuste[] }

/** Linha do tempo do ajuste: loja → alfaiate → pronto → avisado → entregue. */
function EtapasAjuste({ a }: { a: Ajuste }) {
  const passos = ['Loja', 'Alfaiate', 'Pronto', 'Avisado', 'Entregue']
  const atual = a.status === 'aguardando' ? 0 : a.status === 'alfaiate' ? 1 : a.status === 'pronto' ? (a.avisado_em ? 3 : 2) : a.status === 'entregue' ? 4 : -1
  if (atual < 0) return null
  return (
    <ol className="aj-linha" aria-label="Etapa do ajuste">
      {passos.map((p, n) => <li key={p} className={cx(n < atual && 'feito', n === atual && 'atual')}>{p}</li>)}
    </ol>
  )
}

export function Ajustes() {
  const { admin, hoje, recarregarAjustes } = useApp()
  const [filtro, setFiltro] = useState<Filtro>('abertos')
  const [novo, setNovo] = useState(false)
  const [etapa, setEtapa] = useState<string | null>(null)
  const [editar, setEditar] = useState<Ajuste | null>(null)
  const { dados, erro, carregando, recarregar } = useDados(() => rpc<Ajuste[]>('listar_ajustes', { p_filtro: filtro }), [filtro], { intervalo: 90000 })

  const atualizar = async () => {
    await recarregar(true)
    recarregarAjustes()
  }

  const lista = dados || []
  const atrasado = (a: Ajuste) => a.status !== 'pronto' && diffDias(a.data_cliente, hoje) < 0
  const porData = (x: Ajuste, y: Ajuste) => x.data_cliente.localeCompare(y.data_cliente)
  const porPronto = (x: Ajuste, y: Ajuste) => (x.pronto_em || '').localeCompare(y.pronto_em || '')
  const etapas: Grupo[] = [
    { k: 'avisar', titulo: 'Avisar o cliente', curto: 'Avisar cliente', ic: 'whatsapp', cor: 'ok',
      dica: 'A peça já voltou do alfaiate. Toque em “Avisar cliente” para mandar a mensagem no WhatsApp. Avisou por ligação ou pessoalmente? Use “Já avisei”.',
      itens: lista.filter((a) => a.status === 'pronto' && !a.avisado_em).sort(porPronto) },
    { k: 'retirar', titulo: 'Esperando o cliente retirar', curto: 'Retirada', ic: 'check', cor: 'info',
      dica: 'Cliente já foi avisado. Quando ele buscar, toque em “Cliente retirou”. Se faz mais de 3 dias, mande um lembrete.',
      itens: lista.filter((a) => a.status === 'pronto' && !!a.avisado_em).sort((x, y) => (x.avisado_em || '').localeCompare(y.avisado_em || '')) },
    { k: 'alfaiate', titulo: 'No alfaiate', curto: 'No alfaiate', ic: 'tesoura', cor: 'alerta',
      dica: 'Com o alfaiate. No dia de buscar, pegue a peça e toque em “Peguei, está pronto”.',
      itens: lista.filter((a) => a.status === 'alfaiate').sort((x, y) => x.data_alfaiate.localeCompare(y.data_alfaiate)) },
    { k: 'enviar', titulo: 'Enviar ao alfaiate', curto: 'Enviar', ic: 'relogio', cor: 'neutro',
      dica: 'Peças na loja esperando ir para o alfaiate. Quando levar, toque em “Enviei ao alfaiate”.',
      itens: lista.filter((a) => a.status === 'aguardando').sort(porData) },
  ]
  const nAtrasados = lista.filter(atrasado).length
  const nBuscarHoje = lista.filter((a) => a.status === 'alfaiate' && diffDias(a.data_alfaiate, hoje) <= 0).length
  const visiveis = filtro === 'abertos' ? etapas.filter((g) => (!etapa || g.k === etapa) && g.itens.length) : []

  return (
    <div className="pagina">
      <Cabecalho titulo="Ajustes" sub="Alfaiataria: do alfaiate até o cliente retirar"
        acao={admin && <Botao variante="primario" tam="p" icone="plus" onClick={() => setNovo(true)}>Novo</Botao>} />
      <Segmentos opcoes={[{ v: 'abertos', r: 'Em aberto' }, { v: 'entregue', r: 'Entregues' }, { v: 'cancelado', r: 'Cancelados' }]} valor={filtro} onChange={(f) => { setFiltro(f); setEtapa(null) }} />

      {filtro === 'abertos' && lista.length > 0 && (
        <>
          <div className="aj-fluxo" role="tablist" aria-label="Etapas do ajuste">
            {(['enviar', 'alfaiate', 'avisar', 'retirar'] as const).map((k) => etapas.find((g) => g.k === k)!).map((g, n) => (
              <button key={g.k} type="button" role="tab" aria-selected={etapa === g.k}
                className={cx('aj-etapa', `aj-etapa-${g.cor}`, etapa === g.k && 'aj-etapa-on', !g.itens.length && 'aj-etapa-vazia')}
                onClick={() => setEtapa(etapa === g.k ? null : g.k)}>
                <span className="aj-etapa-n">{n + 1}</span>
                <b>{g.itens.length}</b>
                <small>{g.curto}</small>
              </button>
            ))}
          </div>
          {(nAtrasados > 0 || nBuscarHoje > 0) && (
            <div className="aj-alertas">
              {nAtrasados > 0 && <span className="alerta alerta-perigo"><Icone nome="alerta" tam={16} /> <b>{nAtrasados}</b> passou do dia combinado com o cliente</span>}
              {nBuscarHoje > 0 && <button type="button" className="alerta alerta-alerta" onClick={() => setEtapa('alfaiate')}><Icone nome="tesoura" tam={16} /> <b>{nBuscarHoje}</b> para buscar no alfaiate hoje</button>}
            </div>
          )}
        </>
      )}

      {carregando && !dados ? <Carregando /> : erro && !dados ? <Erro msg={erro} tentar={() => recarregar()} /> : lista.length === 0 ? (
        <Vazio icone="tesoura" titulo={filtro === 'abertos' ? 'Nenhum ajuste em andamento' : 'Nada por aqui'}
          texto={filtro === 'abertos' ? 'Os ajustes são criados junto com a venda (passo 5) ou pelo botão “Novo”.' : undefined} />
      ) : filtro !== 'abertos' ? (
        <div className="lista-cards">
          {lista.map((a) => <CardAjuste key={a.id} a={a} onMudou={atualizar} onEditar={() => setEditar(a)} />)}
        </div>
      ) : visiveis.length === 0 ? (
        <Vazio icone="check" titulo="Nada nesta etapa" texto="Toque na etapa de novo para ver todos." />
      ) : (
        visiveis.map((g) => (
          <section key={g.k} className={cx('grupo-aj', g.k === 'avisar' && 'grupo-aj-destaque')}>
            <h2 className={`grupo-tit grupo-${g.cor}`}><Icone nome={g.ic} tam={17} /> {g.titulo} <span>{g.itens.length}</span></h2>
            <p className="muted mini grupo-dica">{g.dica}</p>
            <div className="lista-cards">
              {g.itens.map((a) => <CardAjuste key={a.id} a={a} onMudou={atualizar} onEditar={() => setEditar(a)} />)}
            </div>
          </section>
        ))
      )}

      {admin && <NovoAjuste aberta={novo} fechar={() => setNovo(false)} aoSalvar={atualizar} />}
      {admin && editar && <EditarAjuste a={editar} fechar={() => setEditar(null)} aoSalvar={atualizar} />}
    </div>
  )
}

export function CardAjuste({ a, onMudou, onEditar, compacto }: { a: Ajuste; onMudou: () => void; onEditar?: () => void; compacto?: boolean }) {
  const { admin, hoje } = useApp()
  const toast = useToast()
  const confirmar = useConfirmar()
  const [ocupado, setOcupado] = useState(false)
  const st = STATUS_AJUSTE[a.status]
  const aberto = ['aguardando', 'alfaiate', 'pronto'].includes(a.status)
  const dCli = diffDias(a.data_cliente, hoje)
  const dAlf = diffDias(a.data_alfaiate, hoje)
  const wa = linkWhatsApp(a.cliente_whatsapp, msgAjustePronto(a))

  async function mudar(status: StatusAjuste, msg: string) {
    setOcupado(true)
    try {
      await rpc('mudar_status_ajuste', { p_id: a.id, p_status: status })
      toast(msg)
      onMudou()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setOcupado(false)
    }
  }
  async function avisado() {
    try {
      await rpc('marcar_avisado', { p_id: a.id })
      onMudou()
    } catch { /* o WhatsApp já abriu; não bloqueia */ }
  }
  async function jaAvisei() {
    setOcupado(true)
    try {
      await rpc('marcar_avisado', { p_id: a.id })
      toast('Marcado como avisado')
      onMudou()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setOcupado(false)
    }
  }
  async function cancelar() {
    const ok = await confirmar({ titulo: 'Cancelar ajuste?', texto: `${a.peca} de ${a.cliente_nome}`, ok: 'Cancelar ajuste', perigo: true })
    if (ok) mudar('cancelado', 'Ajuste cancelado')
  }

  return (
    <article className={cx('card aj', aberto && dCli < 0 && a.status !== 'pronto' && 'aj-atrasado')}>
      <header className="aj-cab">
        <div className="aj-cli">
          <strong>{a.cliente_nome}</strong>
          <span className="muted mini">#{a.numero}{a.venda_numero ? ` · venda #${a.venda_numero} de ${dataBR(a.venda_data)}` : ''}{a.vendedor_nome ? ` · ${a.vendedor_nome}` : ''}</span>
        </div>
        <Selo cor={st.cor}>{st.rotulo}</Selo>
      </header>
      <p className="aj-peca"><Icone nome="tesoura" tam={15} /> <b>{a.peca}</b>{a.servicos.length > 0 && ` — ${a.servicos.join(', ')}`}</p>
      {a.descricao && <p className="muted aj-desc">{a.descricao}</p>}
      <MedidasCliente clienteId={a.cliente_id} compacto />

      {!compacto && <EtapasAjuste a={a} />}
      {aberto ? (
        <div className="aj-datas">
          {a.status !== 'pronto' && (
            <div className={cx('aj-data', a.status === 'alfaiate' && dAlf <= 0 && 'aj-data-alerta')}>
              <span className="muted">Pegar no alfaiate</span>
              <b>{dataCurta(a.data_alfaiate)}</b>
              <small>{relativo(a.data_alfaiate, hoje)}</small>
            </div>
          )}
          <div className={cx('aj-data', dCli < 0 && a.status !== 'pronto' && 'aj-data-perigo', dCli >= 0 && dCli <= 1 && 'aj-data-alerta')}>
            <span className="muted">Cliente precisa</span>
            <b>{dataCurta(a.data_cliente)}</b>
            <small>{relativo(a.data_cliente, hoje)}</small>
          </div>
        </div>
      ) : (
        <p className="muted mini">
          {a.status === 'entregue' ? `Entregue em ${dataHoraBR(a.entregue_em)}` : `Combinado para ${dataBR(a.data_cliente)}`}
        </p>
      )}
      {a.status === 'pronto' && (
        <p className={cx('mini aj-situacao', !a.avisado_em ? 'aj-sit-avisar' : diasDesde(a.avisado_em, hoje) >= 3 ? 'aj-sit-lembrar' : 'muted')}>
          <Icone nome={a.avisado_em ? 'check' : 'whatsapp'} tam={13} />{' '}
          {!a.avisado_em
            ? <>Pronto {quando(a.pronto_em, hoje)} — <b>falta avisar o cliente</b></>
            : <>Cliente avisado {quando(a.avisado_em, hoje)} ({dataHoraBR(a.avisado_em)}){diasDesde(a.avisado_em, hoje) >= 3 ? ' — ainda não retirou' : ''}</>}
        </p>
      )}

      {!compacto && aberto && (
        <div className="aj-acoes">
          {admin && a.status === 'aguardando' && <Botao variante="primario" carregando={ocupado} icone="seta" onClick={() => mudar('alfaiate', 'Marcado como enviado ao alfaiate')}>Enviei ao alfaiate</Botao>}
          {admin && a.status === 'alfaiate' && <Botao variante="primario" carregando={ocupado} icone="check" onClick={() => mudar('pronto', 'Peça pronta! Agora avise o cliente.')}>Peguei, está pronto</Botao>}
          {a.status === 'pronto' && !a.avisado_em && (
            <>
              {wa && <LinkWhats href={wa} onClick={avisado}>Avisar cliente</LinkWhats>}
              <Botao variante="fantasma" tam="p" icone="check" carregando={ocupado} onClick={jaAvisei}>Já avisei</Botao>
            </>
          )}
          {admin && a.status === 'pronto' && a.avisado_em && <Botao variante="primario" carregando={ocupado} icone="check" onClick={() => mudar('entregue', 'Ajuste entregue ao cliente')}>Cliente retirou</Botao>}
          {a.status === 'pronto' && a.avisado_em && wa && <LinkWhats href={wa} tam="p" onClick={avisado}>Lembrar de novo</LinkWhats>}
          {admin && a.status === 'pronto' && !a.avisado_em && (
            <button type="button" className="link mini" onClick={() => mudar('entregue', 'Ajuste entregue ao cliente')}>Cliente já retirou</button>
          )}
          {!admin && a.status !== 'pronto' && wa && (
            <LinkWhats href={linkWhatsApp(a.cliente_whatsapp)} tam="p">Conversar</LinkWhats>
          )}
          {admin && (
            <details className="menu-mais">
              <summary className="btn btn-fantasma btn-m" aria-label="Mais opções">•••</summary>
              <div className="menu-mais-lista">
                {onEditar && <button onClick={onEditar}><Icone nome="editar" tam={16} /> Editar datas / serviços</button>}
                {a.status !== 'aguardando' && <button onClick={() => mudar(a.status === 'pronto' ? 'alfaiate' : 'aguardando', 'Status voltado')}><Icone nome="esquerda" tam={16} /> Voltar etapa</button>}
                <button className="perigo-txt" onClick={cancelar}><Icone nome="fechar" tam={16} /> Cancelar ajuste</button>
              </div>
            </details>
          )}
        </div>
      )}
      {!aberto && admin && a.status === 'entregue' && !compacto && (
        <div className="aj-acoes"><Botao tam="p" variante="fantasma" onClick={() => mudar('pronto', 'Ajuste reaberto')}>Reabrir</Botao></div>
      )}
      {a.cliente_whatsapp && <p className="muted mini aj-fone">{foneBR(a.cliente_whatsapp)}</p>}
    </article>
  )
}

function diasDesde(ts: string | null, hoje: string) {
  return ts ? -diffDias(dataSP(ts), hoje) : 0
}
function quando(ts: string | null, hoje: string) {
  if (!ts) return ''
  const d = diasDesde(ts, hoje)
  return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`
}
/** Data (AAAA-MM-DD) de um timestamp no horário de São Paulo. */
function dataSP(ts: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(ts))
}

function vazioAjuste() {
  return { peca: 'Terno', servicos: [] as string[], descricao: '', data_cliente: '', data_alfaiate: '', alfaiateManual: false, enviado: false }
}

function NovoAjuste({ aberta, fechar, aoSalvar }: { aberta: boolean; fechar: () => void; aoSalvar: () => void }) {
  const { hoje } = useApp()
  const toast = useToast()
  const [cliente, setCliente] = useState<Cliente | null>(null)
  const [a, setA] = useState(vazioAjuste)
  const [salvando, setSalvando] = useState(false)
  const up = (p: Partial<typeof a>) => setA((x) => ({ ...x, ...p }))
  const definirDataCliente = (d: string) =>
    setA((x) => {
      const alf = x.alfaiateManual && x.data_alfaiate && x.data_alfaiate <= d ? x.data_alfaiate : somarDias(d, -1) < hoje ? hoje : somarDias(d, -1)
      return { ...x, data_cliente: d, data_alfaiate: alf > d ? d : alf }
    })

  async function salvar() {
    if (!cliente) return toast('Selecione o cliente', 'erro')
    if (!a.servicos.length && !a.descricao.trim()) return toast('Informe o ajuste', 'erro')
    if (!a.data_cliente) return toast('Informe a data do cliente', 'erro')
    setSalvando(true)
    try {
      await rpc('salvar_ajuste', { p_ajuste: { ...a, cliente_id: cliente.id } })
      toast('Ajuste registrado')
      setCliente(null)
      setA(vazioAjuste())
      fechar()
      aoSalvar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }
  return (
    <Folha aberta={aberta} fechar={fechar} titulo="Novo ajuste" rodape={<Botao variante="primario" bloco tam="g" carregando={salvando} onClick={salvar}>Salvar ajuste</Botao>}>
      <p className="muted mini">Para ajuste sem venda nova (ex.: cliente trouxe a peça). Para venda com ajuste, use “Nova venda”.</p>
      <Card titulo="Cliente">
        <BuscaCliente selecionado={cliente} onSelect={setCliente} />
        {cliente && <MedidasCliente cliente={cliente} aoSalvar={setCliente} />}
      </Card>
      <FormAjuste a={a} up={up} hoje={hoje} definirDataCliente={definirDataCliente} />
    </Folha>
  )
}

function EditarAjuste({ a: orig, fechar, aoSalvar }: { a: Ajuste; fechar: () => void; aoSalvar: () => void }) {
  const { hoje } = useApp()
  const toast = useToast()
  const [a, setA] = useState({ peca: orig.peca, servicos: orig.servicos, descricao: orig.descricao || '', data_cliente: orig.data_cliente, data_alfaiate: orig.data_alfaiate, alfaiateManual: true, enviado: orig.status !== 'aguardando' })
  const [salvando, setSalvando] = useState(false)
  const up = (p: Partial<typeof a>) => setA((x) => ({ ...x, ...p }))
  const definirDataCliente = (d: string) => setA((x) => ({ ...x, data_cliente: d, data_alfaiate: x.data_alfaiate > d ? d : x.data_alfaiate }))
  async function salvar() {
    setSalvando(true)
    try {
      await rpc('salvar_ajuste', { p_ajuste: { id: orig.id, peca: a.peca, servicos: a.servicos, descricao: a.descricao, data_cliente: a.data_cliente, data_alfaiate: a.data_alfaiate } })
      toast('Ajuste atualizado')
      fechar()
      aoSalvar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }
  return (
    <Folha aberta fechar={fechar} titulo={`Editar ajuste · ${orig.cliente_nome}`} rodape={<Botao variante="primario" bloco tam="g" carregando={salvando} onClick={salvar}>Salvar</Botao>}>
      <FormAjuste edicao a={a} up={up} hoje={hoje < orig.data_alfaiate ? hoje : orig.data_alfaiate} definirDataCliente={definirDataCliente} />
    </Folha>
  )
}

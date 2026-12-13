import { useEffect, useMemo, useState } from 'react'
import { rpc } from '../lib/api'
import { ir, useApp, useDados, useToast } from '../lib/store'
import { dataBR, diaSemana, dinheiro, dinheiroCurto, foneBR, lerDinheiro, mesNome, primeiroNome } from '../lib/format'
import { FORMAS_DIF_DEVOLVIDA, FORMAS_DIF_PAGA, MOTIVOS_TROCA, gradeDoProduto } from '../lib/constantes'
import { linkWhatsApp } from '../lib/whatsapp'
import type { Cliente, Produto, Troca, Venda } from '../lib/types'
import { Botao, Busca, Cabecalho, Campo, Carregando, Chips, Erro, Folha, LinkWhats, NavMes, Passo, Segmentos, Selo, Stat, Vazio, cx } from '../components/ui'
import { Icone } from '../components/Icone'
import { MedidasCliente } from '../components/Medidas'
import { SeletorTamanho } from '../components/Tamanho'
import { BuscaCliente, EscolherProduto } from './NovaVenda'

// =====================================================================  LISTA DE TROCAS
export function Trocas() {
  const { admin, hoje } = useApp()
  const [am, setAm] = useState({ ano: +hoje.slice(0, 4), mes: +hoje.slice(5, 7) })
  const [busca, setBusca] = useState('')
  const [buscaDeb, setBuscaDeb] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setBuscaDeb(busca.trim()), 300)
    return () => clearTimeout(t)
  }, [busca])
  const de = `${am.ano}-${String(am.mes).padStart(2, '0')}-01`
  const ultimo = new Date(Date.UTC(am.ano, am.mes, 0)).getUTCDate()
  const ate = `${am.ano}-${String(am.mes).padStart(2, '0')}-${String(ultimo).padStart(2, '0')}`
  const { dados, erro, carregando, recarregar } = useDados(
    () => rpc<Troca[]>('listar_trocas', { p_filtros: { de, ate: ate > hoje ? hoje : ate, busca: buscaDeb || null } }),
    [de, ate, buscaDeb],
  )
  const validas = (dados || []).filter((t) => !t.cancelada)
  const recebido = validas.filter((t) => t.diferenca > 0 && !semCobranca(t.forma)).reduce((s, t) => s + t.diferenca, 0)
  const devolvido = validas.filter((t) => t.diferenca < 0 && t.forma !== 'Sem devolução').reduce((s, t) => s - t.diferenca, 0)
  const pecas = validas.reduce((s, t) => s + t.itens.filter((i) => i.tipo === 'entrou').reduce((a, i) => a + i.quantidade, 0), 0)

  return (
    <div className="pagina pagina-estreita">
      <Cabecalho titulo="Trocas" sub="O que entrou, o que saiu e como ficou a diferença"
        voltar={() => ir('mais')}
        acao={admin && <Botao variante="primario" tam="p" icone="plus" onClick={() => ir('nova-troca')}>Nova troca</Botao>} />
      <NavMes ano={am.ano} mes={am.mes} onChange={(ano, mes) => setAm({ ano, mes })} max={{ ano: +hoje.slice(0, 4), mes: +hoje.slice(5, 7) }} />
      <div className="grade-3">
        <Stat rotulo="Trocas" valor={validas.length} sub={`${pecas} ${pecas === 1 ? 'peça voltou' : 'peças voltaram'}`} />
        <Stat rotulo="Diferença recebida" valor={dinheiroCurto(recebido)} />
        <Stat rotulo="Devolvido / vale" valor={dinheiroCurto(devolvido)} />
      </div>
      <Busca valor={busca} onChange={setBusca} placeholder="Buscar por cliente, peça ou nº da troca" />
      {carregando && !dados ? <Carregando /> : erro && !dados ? <Erro msg={erro} tentar={() => recarregar()} /> : !dados?.length ? (
        <Vazio icone="atualizar" titulo={busca ? 'Nenhuma troca encontrada' : `Nenhuma troca em ${mesNome(am.ano, am.mes)}`}
          texto={admin && !busca ? 'Registre a troca para guardar o que voltou para a loja, o que o cliente levou e como foi acertada a diferença.' : undefined}>
          {admin && !busca && <Botao variante="primario" icone="plus" onClick={() => ir('nova-troca')}>Registrar troca</Botao>}
        </Vazio>
      ) : (
        <div className="lista-cards">
          {dados.map((t) => <CardTroca key={t.id} t={t} aoMudar={() => recarregar(true)} />)}
        </div>
      )}
    </div>
  )
}

const semCobranca = (f: string | null) => !!f && f.startsWith('Sem cobrança')

export function textoDiferenca(t: Pick<Troca, 'diferenca' | 'forma' | 'parcelas'>) {
  if (t.diferenca > 0) {
    if (semCobranca(t.forma)) return `Diferença de ${dinheiro(t.diferenca)} sem cobrança (cortesia)`
    return `Cliente pagou ${dinheiro(t.diferenca)} · ${t.forma}${t.parcelas ? ` em ${t.parcelas}x` : ''}`
  }
  if (t.diferenca < 0) {
    if (t.forma === 'Sem devolução') return `Diferença de ${dinheiro(-t.diferenca)} sem devolução`
    if (t.forma?.startsWith('Vale-troca')) return `Vale-troca de ${dinheiro(-t.diferenca)} para o cliente`
    return `Loja devolveu ${dinheiro(-t.diferenca)} · ${t.forma}`
  }
  return 'Sem diferença de valor'
}

function linhasItens(t: Troca, tipo: 'entrou' | 'saiu') {
  return t.itens.filter((i) => i.tipo === tipo).map((i) => `${i.quantidade}× ${i.produto_nome}${i.tamanho ? ` (${i.tamanho})` : ''}`)
}

export function msgTroca(t: Troca) {
  const entrou = linhasItens(t, 'entrou')
  const saiu = linhasItens(t, 'saiu')
  return (
    `Olá, ${primeiroNome(t.cliente_nome)}! Aqui é da Mens Wear.\n\n` +
    `Sua troca #${t.numero} foi registrada (${dataBR(t.data)}):\n` +
    `• Devolveu: ${entrou.join(', ')}\n` +
    (saiu.length ? `• Levou: ${saiu.join(', ')}\n` : '') +
    `• ${textoDiferenca(t)}\n\n` +
    `Obrigado pela preferência! Qualquer dúvida, é só chamar por aqui.`
  )
}

export function CardTroca({ t, aoMudar, semCliente }: { t: Troca; aoMudar: () => void; semCliente?: boolean }) {
  const [aberta, setAberta] = useState(false)
  const entrou = linhasItens(t, 'entrou')
  const saiu = linhasItens(t, 'saiu')
  const cor = t.diferenca > 0 ? 'troca-dif-paga' : t.diferenca < 0 ? 'troca-dif-devolve' : 'troca-dif-zero'
  return (
    <>
      <article className={cx('card card-click troca-card', t.cancelada && 'cancelada')} onClick={() => setAberta(true)}>
        <div className="venda-topo">
          <div className="venda-tit">
            <strong>{semCliente ? `Troca #${t.numero}` : t.cliente_nome || 'Cliente sem cadastro'}</strong>
            <span className="muted mini">{semCliente ? '' : `#${t.numero} · `}{dataBR(t.data, false)} · {t.vendedor_nome}{t.venda_numero ? ` · venda #${t.venda_numero}` : ''}</span>
          </div>
          <span className="selos">
            {t.motivo && <Selo>{t.motivo}</Selo>}
            {t.cancelada && <Selo cor="perigo">cancelada</Selo>}
          </span>
        </div>
        <div className="troca-linhas">
          <div className="troca-lado troca-entrou"><h4>Entrou na loja</h4><span className="mini">{entrou.join(', ')}</span></div>
          <div className="troca-lado troca-saiu"><h4>Saiu com o cliente</h4><span className="mini">{saiu.length ? saiu.join(', ') : <span className="muted">Nada (só devolução)</span>}</span></div>
        </div>
        <div className={cx('troca-dif', cor)}><span>{textoDiferenca(t)}</span></div>
      </article>
      <DetalheTroca t={t} aberta={aberta} fechar={() => setAberta(false)} aoMudar={aoMudar} />
    </>
  )
}

function DetalheTroca({ t, aberta, fechar, aoMudar }: { t: Troca; aberta: boolean; fechar: () => void; aoMudar: () => void }) {
  const { admin } = useApp()
  const toast = useToast()
  const [cancelar, setCancelar] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const wa = t.cliente_whatsapp ? linkWhatsApp(t.cliente_whatsapp, msgTroca(t)) : null

  async function confirmarCancelamento() {
    setSalvando(true)
    try {
      await rpc('cancelar_troca', { p_id: t.id, p_motivo: motivo })
      toast(`Troca #${t.numero} cancelada`)
      setCancelar(false)
      fechar()
      aoMudar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Folha aberta={aberta} fechar={fechar} titulo={`Troca #${t.numero}`}
      rodape={!t.cancelada && (wa || admin) ? (
        <div className="linha-btns">
          {wa && <LinkWhats href={wa}>Enviar comprovante</LinkWhats>}
          {admin && <Botao variante="fantasma" className="perigo-txt" onClick={() => setCancelar(true)}>Cancelar troca</Botao>}
        </div>
      ) : undefined}>
      <dl className="resumo">
        <div><dt>Data</dt><dd>{dataBR(t.data)} · {diaSemana(t.data)}</dd></div>
        <div><dt>Cliente</dt><dd>{t.cliente_id ? <a href={`#/clientes/${t.cliente_id}`}>{t.cliente_nome}</a> : t.cliente_nome || 'Sem cadastro'}{t.cliente_whatsapp ? ` · ${foneBR(t.cliente_whatsapp)}` : ''}</dd></div>
        <div><dt>Atendeu</dt><dd>{t.vendedor_nome}</dd></div>
        {t.venda_numero && <div><dt>Venda de origem</dt><dd>#{t.venda_numero}</dd></div>}
        {t.motivo && <div><dt>Motivo</dt><dd>{t.motivo}</dd></div>}
      </dl>
      {t.cliente_id && <MedidasCliente clienteId={t.cliente_id} />}
      <h3 className="secao-tit troca-entrou">Entrou na loja (devolvido)</h3>
      <ul className="resumo-itens">
        {t.itens.filter((i) => i.tipo === 'entrou').map((i, k) => (
          <li key={k}><span>{i.quantidade}× {i.produto_nome}{i.tamanho ? ` (${i.tamanho})` : ''}</span><span>{dinheiro(i.valor_unit * i.quantidade)}</span></li>
        ))}
        <li className="resumo-total"><span>Total que voltou</span><strong>{dinheiro(t.valor_entrou)}</strong></li>
      </ul>
      <h3 className="secao-tit troca-saiu">Saiu com o cliente</h3>
      {t.itens.some((i) => i.tipo === 'saiu') ? (
        <ul className="resumo-itens">
          {t.itens.filter((i) => i.tipo === 'saiu').map((i, k) => (
            <li key={k}><span>{i.quantidade}× {i.produto_nome}{i.tamanho ? ` (${i.tamanho})` : ''}</span><span>{dinheiro(i.valor_unit * i.quantidade)}</span></li>
          ))}
          <li className="resumo-total"><span>Total que saiu</span><strong>{dinheiro(t.valor_saiu)}</strong></li>
        </ul>
      ) : <p className="muted mini">Nenhuma peça (só devolução).</p>}
      <div className={cx('troca-dif', t.diferenca > 0 ? 'troca-dif-paga' : t.diferenca < 0 ? 'troca-dif-devolve' : 'troca-dif-zero')}>
        <span>{textoDiferenca(t)}</span>
      </div>
      {t.venda_diferenca_numero && (
        <p className="aviso-suave mini"><Icone nome="recibo" tam={14} /> A diferença entrou como <b>venda #{t.venda_diferenca_numero}</b> de {t.vendedor_nome} (conta na meta e no ranking){t.cancelada ? ' — cancelada junto com a troca' : ''}.</p>
      )}
      {t.observacoes && <p className="obs">{t.observacoes}</p>}
      {t.cancelada && <p className="erro-txt mini">Troca cancelada{t.motivo_cancelamento ? `: ${t.motivo_cancelamento}` : ''}.</p>}

      <Folha aberta={cancelar} fechar={() => setCancelar(false)} titulo={`Cancelar troca #${t.numero}?`}
        rodape={<div className="linha-btns"><Botao onClick={() => setCancelar(false)}>Voltar</Botao><Botao variante="perigo" carregando={salvando} onClick={confirmarCancelamento}>Cancelar troca</Botao></div>}>
        <p className="muted">A troca continua no histórico, marcada como cancelada.{t.venda_diferenca_numero ? ` A venda #${t.venda_diferenca_numero} (diferença) também é cancelada e sai da meta.` : ''}</p>
        <Campo rotulo="Motivo" opcional><input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Ex.: lançada em duplicidade" /></Campo>
      </Folha>
    </Folha>
  )
}

// =====================================================================  NOVA TROCA
interface ItemT { key: string; produto_id: string | null; produto_nome: string; categoria?: string; tamanho: string; quantidade: number; valor: string }
const novoKey = () => Math.random().toString(36).slice(2)
const valorTexto = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const somaItens = (l: ItemT[]) => Math.round(l.reduce((s, i) => s + (lerDinheiro(i.valor) || 0) * i.quantidade, 0) * 100) / 100

export function NovaTroca({ clienteId }: { clienteId?: string }) {
  const [k, setK] = useState(0)
  return <FormTroca key={k} clienteId={clienteId} reiniciar={() => { setK((x) => x + 1); window.scrollTo(0, 0) }} />
}

function FormTroca({ clienteId, reiniciar }: { clienteId?: string; reiniciar: () => void }) {
  const { vendedores, produtos, hoje } = useApp()
  const toast = useToast()
  const [vendedorId, setVendedorId] = useState<string | null>(null)
  const [modoCli, setModoCli] = useState<'existente' | 'sem'>('existente')
  const [cliente, setCliente] = useState<Cliente | null>(null)
  const [nomeAvulso, setNomeAvulso] = useState('')
  const [vendas, setVendas] = useState<Venda[] | null>(null)
  const [venda, setVenda] = useState<Venda | null>(null)
  const [entrou, setEntrou] = useState<ItemT[]>([])
  const [saiu, setSaiu] = useState<ItemT[]>([])
  const [forma, setForma] = useState<string | null>(null)
  const [parcelas, setParcelas] = useState('2')
  const [motivo, setMotivo] = useState<string | null>(null)
  const [data, setData] = useState(hoje)
  const [obs, setObs] = useState('')
  const [escolher, setEscolher] = useState<'entrou' | 'saiu' | null>(null)
  const [erros, setErros] = useState<string[]>([])
  const [confirmar, setConfirmar] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [feita, setFeita] = useState<Troca | null>(null)

  // Cliente vindo da ficha do cliente
  useEffect(() => {
    if (!clienteId) return
    rpc<{ cliente: Cliente }>('cliente_detalhe', { p_id: clienteId }).then((d) => setCliente(d.cliente)).catch(() => {})
  }, [clienteId])

  // Compras do cliente, para escolher a venda de origem
  useEffect(() => {
    setVendas(null)
    setVenda(null)
    if (!cliente) return
    rpc<Venda[]>('listar_vendas', { p_filtros: { de: '2000-01-01', cliente_id: cliente.id } })
      .then((l) => setVendas(l.filter((v) => !v.cancelada).slice(0, 12)))
      .catch(() => setVendas([]))
  }, [cliente])

  const vEntrou = somaItens(entrou)
  const vSaiu = somaItens(saiu)
  const dif = Math.round((vSaiu - vEntrou) * 100) / 100
  const sinal = dif > 0 ? 1 : dif < 0 ? -1 : 0
  useEffect(() => { setForma(null) }, [sinal])

  const vendAtivos = vendedores.filter((v) => v.ativo)
  const vendedor = vendedores.find((v) => v.id === vendedorId)
  const prodPorNome = useMemo(() => new Map(produtos.map((p) => [p.nome.toLowerCase(), p])), [produtos])

  function escolherVenda(v: Venda | null) {
    setVenda(v)
    if (v && !vendedorId && vendAtivos.some((x) => x.id === v.vendedor_id)) setVendedorId(v.vendedor_id)
  }

  function addDaVenda(i: Venda['itens'][number]) {
    const p = prodPorNome.get(i.produto_nome.toLowerCase())
    setEntrou((l) => [...l, {
      key: novoKey(), produto_id: p?.id || null, produto_nome: i.produto_nome, categoria: p?.categoria,
      tamanho: i.tamanho || '', quantidade: 1, valor: valorTexto(i.brinde ? 0 : Number(i.valor_unit)),
    }])
  }

  function addProduto(p: Produto | null, nomeLivre?: string) {
    const item: ItemT = {
      key: novoKey(), produto_id: p?.id || null, produto_nome: p?.nome || nomeLivre || '', categoria: p?.categoria,
      tamanho: '', quantidade: 1, valor: p?.preco != null ? valorTexto(p.preco) : '',
    }
    if (escolher === 'entrou') setEntrou((l) => [...l, item])
    else setSaiu((l) => [...l, item])
    setEscolher(null)
  }

  function validar() {
    const e: string[] = []
    if (!vendedorId) e.push('Escolha quem atendeu a troca')
    if (modoCli === 'existente' && !cliente) e.push('Selecione o cliente (ou marque “Sem cadastro”)')
    if (!entrou.length) e.push('Adicione a peça que o cliente devolveu')
    ;[...entrou, ...saiu].forEach((i) => {
      if (!i.produto_nome.trim()) e.push('Escolha o produto de cada peça')
      if (lerDinheiro(i.valor) === null) e.push(`${i.produto_nome || 'Peça'}: informe o valor`)
    })
    if (dif !== 0 && !forma) e.push(dif > 0 ? 'Escolha como o cliente pagou a diferença' : 'Escolha como a diferença foi devolvida')
    if (!data || data > hoje) e.push('Data da troca inválida')
    return e
  }

  function revisar() {
    const e = validar()
    setErros(e)
    if (!e.length) setConfirmar(true)
  }

  async function salvar() {
    setSalvando(true)
    try {
      const itens = (l: ItemT[]) => l.map((i) => ({ produto_id: i.produto_id, produto_nome: i.produto_nome, tamanho: i.tamanho, quantidade: i.quantidade, valor_unit: lerDinheiro(i.valor) }))
      const t = await rpc<Troca>('registrar_troca', {
        p_troca: {
          vendedor_id: vendedorId, data, motivo, observacoes: obs,
          cliente: modoCli === 'existente' && cliente ? { id: cliente.id } : nomeAvulso.trim() ? { nome: nomeAvulso.trim() } : null,
          venda_id: venda?.id || null,
          entrou: itens(entrou), saiu: itens(saiu),
          forma: dif !== 0 ? forma : null,
          parcelas: forma === 'Crédito parcelado' ? Number(parcelas) : null,
        },
      })
      toast(`Troca #${t.numero} registrada!`)
      setConfirmar(false)
      setFeita(t)
      window.scrollTo(0, 0)
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }

  if (feita) {
    const wa = feita.cliente_whatsapp ? linkWhatsApp(feita.cliente_whatsapp, msgTroca(feita)) : null
    return (
      <div className="pagina pagina-estreita">
        <div className="sucesso">
          <div className="sucesso-ic"><Icone nome="check" tam={38} /></div>
          <h1>Troca registrada</h1>
          <p className="muted">#{feita.numero} · {dataBR(feita.data)} · {feita.vendedor_nome}</p>
          {feita.cliente_nome && <p>Cliente: <b>{feita.cliente_nome}</b></p>}
          {feita.venda_diferenca_numero && (
            <p className="aviso-suave mini"><Icone nome="recibo" tam={14} /> Diferença de <b>{dinheiro(feita.diferenca)}</b> lançada como venda #{feita.venda_diferenca_numero} de {feita.vendedor_nome}.</p>
          )}
        </div>
        <CardTroca t={feita} aoMudar={() => {}} />
        <div className="sucesso-btns">
          {wa && <LinkWhats href={wa} tam="g" bloco>Enviar comprovante ao cliente</LinkWhats>}
          <Botao variante="primario" tam="g" bloco icone="plus" onClick={reiniciar}>Nova troca</Botao>
          <Botao tam="g" bloco onClick={() => ir('trocas')}>Ver todas as trocas</Botao>
        </div>
      </div>
    )
  }

  return (
    <div className="pagina pagina-estreita com-rodape-fixo">
      <Cabecalho titulo="Nova troca" sub="Registre o que voltou e o que o cliente levou" voltar={() => (history.length > 1 ? history.back() : ir('trocas'))} />

      <Passo n={1} titulo="Cliente">
        <Segmentos<'existente' | 'sem'> opcoes={[{ v: 'existente', r: 'Cliente cadastrado' }, { v: 'sem', r: 'Sem cadastro' }]} valor={modoCli}
          onChange={(v) => { setModoCli(v); if (v === 'sem') setCliente(null) }} />
        {modoCli === 'existente' ? (
          <>
            <BuscaCliente selecionado={cliente} onSelect={setCliente} />
            {cliente && <MedidasCliente cliente={cliente} aoSalvar={setCliente} />}
          </>
        ) : (
          <Campo rotulo="Nome do cliente" opcional><input value={nomeAvulso} onChange={(e) => setNomeAvulso(e.target.value)} maxLength={80} autoCapitalize="words" /></Campo>
        )}
        {cliente && vendas && vendas.length > 0 && (
          <Campo rotulo="De qual compra?" opcional dica="Toque na compra para trazer as peças para a troca">
            <div className="lista-simples-v">
              {vendas.map((v) => (
                <button key={v.id} type="button" className={cx('opcao', venda?.id === v.id && 'opcao-on')} onClick={() => escolherVenda(venda?.id === v.id ? null : v)}>
                  <span className="opcao-txt">
                    <b>#{v.numero} · {dataBR(v.data, false)} · {dinheiro(v.total)}</b>
                    <small className="muted">{v.vendedor_nome} · {v.itens.map((i) => `${i.quantidade}× ${i.produto_nome}`).join(', ')}</small>
                  </span>
                  {venda?.id === v.id ? <Icone nome="check" tam={18} /> : <Icone nome="direita" tam={18} />}
                </button>
              ))}
            </div>
          </Campo>
        )}
        {cliente && vendas && vendas.length === 0 && <p className="muted mini">Nenhuma compra registrada para este cliente.</p>}
      </Passo>

      <Passo n={2} titulo="O que voltou para a loja" extra={entrou.length ? <Selo cor="info">{dinheiro(vEntrou)}</Selo> : undefined}>
        {venda && (
          <div className="venda-orig">
            <span className="muted mini">Peças da venda #{venda.numero} — toque para devolver:</span>
            <div className="venda-orig-itens">
              {venda.itens.map((i, k) => (
                <button key={k} type="button" className="chip" onClick={() => addDaVenda(i)}>
                  <Icone nome="plus" tam={14} /> {i.produto_nome}{i.tamanho ? ` (${i.tamanho})` : ''} · {i.brinde ? 'brinde' : dinheiro(i.valor_unit)}
                </button>
              ))}
            </div>
          </div>
        )}
        <ListaItens itens={entrou} set={setEntrou} />
        <Botao bloco icone="plus" className="btn-tracejado" onClick={() => setEscolher('entrou')}>{entrou.length ? 'Adicionar outra peça devolvida' : 'Adicionar peça devolvida'}</Botao>
      </Passo>

      <Passo n={3} titulo="O que o cliente levou" extra={saiu.length ? <Selo cor="alerta">{dinheiro(vSaiu)}</Selo> : undefined}>
        <ListaItens itens={saiu} set={setSaiu} />
        <Botao bloco icone="plus" className="btn-tracejado" onClick={() => setEscolher('saiu')}>{saiu.length ? 'Adicionar outra peça' : 'Adicionar peça nova'}</Botao>
        {!saiu.length && <p className="muted mini">Se o cliente não levou nada, é uma devolução: a diferença volta para ele.</p>}
      </Passo>

      <Passo n={4} titulo="Diferença">
        <div className={cx('troca-dif', dif > 0 ? 'troca-dif-paga' : dif < 0 ? 'troca-dif-devolve' : 'troca-dif-zero')}>
          <span>{dif > 0 ? 'Cliente paga a diferença' : dif < 0 ? 'Loja devolve ao cliente' : entrou.length ? 'Troca sem diferença de valor' : 'Adicione as peças'}</span>
          <strong>{dinheiro(Math.abs(dif))}</strong>
        </div>
        {(entrou.length > 0 || saiu.length > 0) && <p className="muted mini">Voltou {dinheiro(vEntrou)} · saiu {dinheiro(vSaiu)}</p>}
        {dif > 0 && (
          <>
            <Campo rotulo="Como o cliente pagou?">
              <Chips colunas={2} opcoes={FORMAS_DIF_PAGA.map((x) => ({ v: x, r: x }))} valor={forma} onChange={setForma} />
            </Campo>
            {forma === 'Crédito parcelado' && (
              <Campo rotulo="Parcelas">
                <select value={parcelas} onChange={(e) => setParcelas(e.target.value)}>
                  {Array.from({ length: 11 }, (_, k) => k + 2).map((n) => <option key={n} value={n}>{n}x de {dinheiro(dif / n)}</option>)}
                </select>
              </Campo>
            )}
          </>
        )}
        {dif < 0 && (
          <Campo rotulo="Como foi devolvido?">
            <Chips colunas={2} opcoes={FORMAS_DIF_DEVOLVIDA.map((x) => ({ v: x, r: x }))} valor={forma} onChange={setForma} />
          </Campo>
        )}
      </Passo>

      <Passo n={5} titulo="Atendimento">
        <Campo rotulo="Quem atendeu">
          <Chips colunas={2} opcoes={vendAtivos.map((v) => ({ v: v.id, r: v.nome }))} valor={vendedorId} onChange={setVendedorId} />
        </Campo>
        <Campo rotulo="Motivo" opcional>
          <Chips colunas={3} opcoes={MOTIVOS_TROCA.map((x) => ({ v: x, r: x }))} valor={motivo} onChange={(v) => setMotivo(motivo === v ? null : v)} />
        </Campo>
        <Campo rotulo="Data da troca">
          <input type="date" value={data} max={hoje} onChange={(e) => setData(e.target.value || hoje)} />
        </Campo>
        <Campo rotulo="Observações" opcional>
          <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} maxLength={500} placeholder="Ex.: peça com etiqueta, sem uso" />
        </Campo>
      </Passo>

      {erros.length > 0 && (
        <div className="erro-box erro-lista">
          <Icone nome="alerta" />
          <ul>{erros.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}

      <div className="rodape-fixo">
        <div className="rodape-total">
          <span className="muted">{dif > 0 ? 'Cliente paga' : dif < 0 ? 'Loja devolve' : 'Diferença'}</span>
          <strong>{dinheiro(Math.abs(dif))}</strong>
        </div>
        <Botao variante="primario" tam="g" onClick={revisar}>Revisar troca</Botao>
      </div>

      <EscolherProduto aberta={!!escolher} fechar={() => setEscolher(null)} produtos={produtos} escolher={addProduto}
        titulo={escolher === 'entrou' ? 'Peça que voltou' : 'Peça que o cliente levou'} />

      <Folha aberta={confirmar} fechar={() => setConfirmar(false)} titulo="Confirmar troca"
        rodape={<div className="linha-btns"><Botao onClick={() => setConfirmar(false)}>Corrigir</Botao><Botao variante="primario" carregando={salvando} onClick={salvar}>Registrar troca</Botao></div>}>
        <dl className="resumo">
          <div><dt>Cliente</dt><dd>{modoCli === 'existente' ? cliente?.nome : nomeAvulso || 'Sem cadastro'}</dd></div>
          <div><dt>Atendeu</dt><dd>{vendedor?.nome}</dd></div>
          <div><dt>Data</dt><dd>{dataBR(data)}{data !== hoje && <Selo cor="alerta">não é hoje</Selo>}</dd></div>
          {venda && <div><dt>Venda de origem</dt><dd>#{venda.numero}</dd></div>}
          {motivo && <div><dt>Motivo</dt><dd>{motivo}</dd></div>}
        </dl>
        <h3 className="secao-tit troca-entrou">Entrou</h3>
        <ul className="resumo-itens">
          {entrou.map((i) => <li key={i.key}><span>{i.quantidade}× {i.produto_nome}{i.tamanho ? ` (${i.tamanho})` : ''}</span><span>{dinheiro((lerDinheiro(i.valor) || 0) * i.quantidade)}</span></li>)}
        </ul>
        <h3 className="secao-tit troca-saiu">Saiu</h3>
        {saiu.length ? (
          <ul className="resumo-itens">
            {saiu.map((i) => <li key={i.key}><span>{i.quantidade}× {i.produto_nome}{i.tamanho ? ` (${i.tamanho})` : ''}</span><span>{dinheiro((lerDinheiro(i.valor) || 0) * i.quantidade)}</span></li>)}
          </ul>
        ) : <p className="muted mini">Nada (devolução).</p>}
        <div className={cx('troca-dif', dif > 0 ? 'troca-dif-paga' : dif < 0 ? 'troca-dif-devolve' : 'troca-dif-zero')}>
          <span>{textoDiferenca({ diferenca: dif, forma, parcelas: forma === 'Crédito parcelado' ? Number(parcelas) : null })}</span>
        </div>
        {dif > 0 && !semCobranca(forma) && (
          <p className="aviso-suave mini"><Icone nome="recibo" tam={14} /> Os <b>{dinheiro(dif)}</b> da diferença entram como venda de <b>{vendedor?.nome || 'quem atendeu'}</b> ({forma || 'forma escolhida'}) e contam na meta.</p>
        )}
      </Folha>
    </div>
  )
}

function ListaItens({ itens, set }: { itens: ItemT[]; set: (f: (l: ItemT[]) => ItemT[]) => void }) {
  const upItem = (key: string, p: Partial<ItemT>) => set((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)))
  if (!itens.length) return null
  return (
    <div className="itens">
      {itens.map((i, n) => (
        <div className="item" key={i.key}>
          <div className="item-topo">
            <span className="item-n">{n + 1}</span>
            <strong className="item-nome">{i.produto_nome}</strong>
            <button className="icone-btn" aria-label="Remover peça" onClick={() => set((l) => l.filter((x) => x.key !== i.key))}><Icone nome="lixo" tam={18} /></button>
          </div>
          <Campo rotulo="Tamanho" opcional>
            <SeletorTamanho valor={i.tamanho} onChange={(t) => upItem(i.key, { tamanho: t })} grade={gradeDoProduto(i.categoria, i.produto_nome)} />
          </Campo>
          <div className="item-campos item-campos-2">
            <Campo rotulo="Qtd.">
              <div className="stepper">
                <button type="button" aria-label="Menos" onClick={() => upItem(i.key, { quantidade: Math.max(1, i.quantidade - 1) })}><Icone nome="menos" tam={16} /></button>
                <span>{i.quantidade}</span>
                <button type="button" aria-label="Mais" onClick={() => upItem(i.key, { quantidade: Math.min(99, i.quantidade + 1) })}><Icone nome="plus" tam={16} /></button>
              </div>
            </Campo>
            <Campo rotulo="Valor (un.)">
              <div className="input-prefixo">
                <span>R$</span>
                <input inputMode="decimal" value={i.valor} onChange={(e) => upItem(i.key, { valor: e.target.value.replace(/[^\d.,]/g, '') })} placeholder="0,00" />
              </div>
            </Campo>
          </div>
        </div>
      ))}
    </div>
  )
}

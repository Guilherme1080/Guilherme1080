import { useEffect, useMemo, useRef, useState } from 'react'
import { rpc } from '../lib/api'
import { ir, useApp, useToast } from '../lib/store'
import { dataBR, dataCurta, diaSemana, dinheiro, diffDias, foneBR, foneValido, lerDinheiro, lerNascimento, mascaraFone, mascaraNascimento, relativo, somarDias, textoNascimento } from '../lib/format'
import { FORMAS_PAGAMENTO, PECAS_AJUSTE, SERVICOS_AJUSTE, TAM_CAMISA, TAM_NUMERO, TAM_SAPATO, gradeDoProduto } from '../lib/constantes'
import { linkWhatsApp, msgObrigado } from '../lib/whatsapp'
import { limiteCashback, msgCashbackLembrete, msgCupom } from '../lib/mensagens'
import type { Cliente, Cupom, CupomConsulta, Produto } from '../lib/types'
import { Alternar, Botao, Busca, Campo, Chips, Folha, LinkWhats, Passo, Segmentos, Selo, Vazio, cx } from '../components/ui'
import { Icone } from '../components/Icone'
import { MedidasCliente } from '../components/Medidas'
import { CodigoCupom, EnviarMensagem } from '../components/Mensagem'
import { SeletorTamanho } from '../components/Tamanho'

interface ItemForm {
  key: string; produto_id: string | null; produto_nome: string; tamanho: string; quantidade: number; valor: string; ajustavel: boolean
  categoria?: string; preco?: number | null; minimo?: number | null; brinde?: boolean
}
interface PromoInfo { produto: Produto; pagas: number; brindes: number; permitido: number; faltam: number }
interface AjusteForm { peca: string; servicos: string[]; descricao: string; data_cliente: string; data_alfaiate: string; alfaiateManual: boolean; enviado: boolean }
interface NovoCli { nome: string; whatsapp: string; nasc: string; tam_camisa: string; tam_calca: string; tam_paleto: string; tam_sapato: string; observacoes: string }
interface CupomForm { codigo: string; valor: number; expira_em: string | null; cliente_id: string }
type ModoCli = 'existente' | 'novo' | 'sem'
interface Form {
  vendedorId: string | null
  itens: ItemForm[]
  forma: string | null
  parcelas: string
  desconto: string
  modoCli: ModoCli | null
  cliente: Cliente | null
  novo: NovoCli
  nomeAvulso: string
  ajusteOn: boolean
  ajuste: AjusteForm
  data: string
  obs: string
  cupons: CupomForm[]
  nascExistente: string
}

const RASCUNHO = 'mensuar:rascunho-venda'
const novoKey = () => Math.random().toString(36).slice(2)

function formVazio(hoje: string): Form {
  return {
    vendedorId: null, itens: [], forma: null, parcelas: '2', desconto: '', modoCli: null, cliente: null,
    novo: { nome: '', whatsapp: '', nasc: '', tam_camisa: '', tam_calca: '', tam_paleto: '', tam_sapato: '', observacoes: '' },
    nomeAvulso: '', ajusteOn: false,
    ajuste: { peca: 'Terno', servicos: [], descricao: '', data_cliente: '', data_alfaiate: '', alfaiateManual: false, enviado: false },
    data: hoje, obs: '', cupons: [], nascExistente: '',
  }
}

interface Resultado {
  id: string; numero: number; total: number; subtotal: number; desconto: number; cashback_usado: number; data: string
  forma_pagamento: string; vendedor_nome: string; ajuste_numero: number | null; cliente: Cliente | null; dataEntrega?: string
  cupom: Cupom | null; cupom_saldo: Cupom | null; delta_elegivel: boolean
  cashback_saldo?: { valor: number; qtd: number; codigos: string[]; expira_em: string | null } | null
}

export function NovaVenda() {
  const { vendedores, produtos, hoje, config, recarregarAjustes, recarregarContadores } = useApp()
  const toast = useToast()
  const [f, setF] = useState<Form>(() => {
    try {
      const r = localStorage.getItem(RASCUNHO)
      if (r) {
        const salvo = JSON.parse(r) as Form & { salvoEm?: string }
        if (salvo.salvoEm === hoje) return { ...formVazio(hoje), ...salvo, novo: { ...formVazio(hoje).novo, ...salvo.novo } }
      }
    } catch { /* ignora */ }
    return formVazio(hoje)
  })
  const [escolherProduto, setEscolherProduto] = useState(false)
  const [confirmar, setConfirmar] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erros, setErros] = useState<string[]>([])
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const errosRef = useRef<HTMLDivElement>(null)

  const vendAtivos = vendedores.filter((v) => v.ativo)
  const vendedor = vendedores.find((v) => v.id === f.vendedorId)

  useEffect(() => {
    if (resultado) return
    const temAlgo = f.vendedorId || f.itens.length || f.modoCli
    if (temAlgo) localStorage.setItem(RASCUNHO, JSON.stringify({ ...f, salvoEm: hoje }))
    else localStorage.removeItem(RASCUNHO)
  }, [f, hoje, resultado])

  const up = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }))
  const upAj = (p: Partial<AjusteForm>) => setF((x) => ({ ...x, ajuste: { ...x.ajuste, ...p } }))
  const upNovo = (p: Partial<NovoCli>) => setF((x) => ({ ...x, novo: { ...x.novo, ...p } }))
  const upItem = (key: string, p: Partial<ItemForm>) => setF((x) => ({ ...x, itens: x.itens.map((i) => (i.key === key ? { ...i, ...p } : i)) }))

  const subtotal = f.itens.reduce((s, i) => s + (i.brinde ? 0 : (lerDinheiro(i.valor) || 0) * i.quantidade), 0)
  const promos = useMemo(() => calcularPromos(f.itens, produtos), [f.itens, produtos])
  const desconto = lerDinheiro(f.desconto) || 0
  const base = Math.max(subtotal - desconto, 0)
  // cashback: o cliente paga no mínimo X%; o cupom cobre só o resto
  const cbDisp = f.cupons.reduce((t, c) => t + c.valor, 0)
  const cbMax = Math.floor(Math.round(base * 100) * (100 - config.cashback_min_pago_pct) / 100) / 100
  const cbUsado = f.cupons.length ? Math.max(0, Math.min(cbDisp, cbMax)) : 0
  const cbSobra = Math.round((cbDisp - cbUsado) * 100) / 100
  const total = Math.round((base - cbUsado) * 100) / 100
  const clienteId = f.modoCli === 'existente' ? f.cliente?.id : null
  const temCliente = (f.modoCli === 'existente' && !!f.cliente) || f.modoCli === 'novo'
  const cbGanho = temCliente && config.cashback_ativo && cbUsado === 0 ? Math.round(total * config.cashback_pct) / 100 : 0
  const abaixoTabela = f.itens.some((i) => !i.brinde && i.preco != null && (lerDinheiro(i.valor) ?? i.preco) < i.preco)
  const formaGuelta = !!f.forma && config.delta_formas.includes(f.forma)
  const deltaElegivel = formaGuelta && desconto === 0 && cbUsado === 0 && total > 0 && !abaixoTabela
  const pecas = f.itens.reduce((s, i) => s + i.quantidade, 0)

  function addProduto(p: Produto | null, nomeLivre?: string) {
    const item: ItemForm = {
      key: novoKey(), produto_id: p?.id || null, produto_nome: p?.nome || nomeLivre || '', tamanho: '', quantidade: 1,
      valor: p?.preco != null ? valorTexto(p.preco) : '', ajustavel: !!p?.ajustavel,
      categoria: p?.categoria, preco: p?.preco ?? null, minimo: p?.preco_minimo ?? null,
    }
    setF((x) => {
      const n: Form = { ...x, itens: [...x.itens, item] }
      if (item.ajustavel && !x.ajusteOn && x.itens.every((i) => !i.ajustavel)) {
        // sugere ajuste para peças de alfaiataria
        n.ajuste = { ...x.ajuste, peca: pecaDoProduto(item.produto_nome) }
      }
      return n
    })
    setEscolherProduto(false)
  }

  // Peça grátis da promoção "leve X, pague Y": entra com o mesmo produto e valor zero.
  function addBrinde(pi: PromoInfo) {
    const qtd = pi.permitido - pi.brindes
    if (qtd <= 0) return
    const base = f.itens.find((i) => i.produto_id === pi.produto.id && !i.brinde)
    setF((x) => {
      const existente = x.itens.find((i) => i.produto_id === pi.produto.id && i.brinde)
      if (existente) return { ...x, itens: x.itens.map((i) => (i === existente ? { ...i, quantidade: i.quantidade + qtd } : i)) }
      const item: ItemForm = {
        key: novoKey(), produto_id: pi.produto.id, produto_nome: pi.produto.nome, tamanho: base?.tamanho || '', quantidade: qtd,
        valor: '0', ajustavel: !!pi.produto.ajustavel, categoria: pi.produto.categoria, preco: pi.produto.preco, minimo: null, brinde: true,
      }
      return { ...x, itens: [...x.itens, item] }
    })
  }

  function definirDataCliente(d: string) {
    setF((x) => {
      const alf = x.ajuste.alfaiateManual && x.ajuste.data_alfaiate && x.ajuste.data_alfaiate <= d
        ? x.ajuste.data_alfaiate
        : maxData(hoje, somarDias(d, -1))
      return { ...x, ajuste: { ...x.ajuste, data_cliente: d, data_alfaiate: alf > d ? d : alf } }
    })
  }

  function validar(): string[] {
    const e: string[] = []
    if (!f.vendedorId) e.push('Escolha o vendedor')
    if (!f.itens.length) e.push('Adicione pelo menos uma peça')
    f.itens.forEach((i, n) => {
      if (!i.produto_nome.trim()) e.push(`Peça ${n + 1}: escolha o produto`)
      const v = lerDinheiro(i.valor)
      if (!i.brinde && v === null) e.push(`Peça ${n + 1} (${i.produto_nome || 'sem nome'}): informe o valor`)
    })
    promos.forEach((pi) => {
      if (pi.brindes > pi.permitido) {
        e.push(`${pi.produto.nome}: com ${pi.pagas} paga(s) o cliente ganha ${pi.permitido} de brinde (leve ${pi.produto.promo_leve}, pague ${pi.produto.promo_pague}). Tire ${pi.brindes - pi.permitido} brinde(s).`)
      }
    })
    if (f.desconto && lerDinheiro(f.desconto) === null) e.push('Desconto inválido')
    if (desconto > subtotal) e.push('O desconto é maior que o valor das peças')
    if (!f.forma) e.push('Escolha a forma de pagamento')
    if (!f.modoCli) e.push('Informe se o cliente quer cadastro')
    if (f.modoCli === 'existente' && !f.cliente) e.push('Selecione o cliente cadastrado')
    if (f.modoCli === 'novo') {
      if (!f.novo.nome.trim()) e.push('Informe o nome do cliente')
      if (!foneValido(f.novo.whatsapp)) e.push('Informe o WhatsApp do cliente com DDD')
    }
    if (f.ajusteOn) {
      if (f.modoCli === 'sem' || !f.modoCli) e.push('Para registrar ajuste o cliente precisa estar cadastrado (com WhatsApp)')
      if (!f.ajuste.servicos.length && !f.ajuste.descricao.trim()) e.push('Marque qual ajuste será feito')
      if (!f.ajuste.data_cliente) e.push('Informe para quando o cliente precisa da peça')
      if (f.ajuste.data_alfaiate && f.ajuste.data_cliente && f.ajuste.data_alfaiate > f.ajuste.data_cliente) e.push('A data do alfaiate precisa ser antes da entrega ao cliente')
    }
    if (!f.data || f.data > hoje) e.push('Data da venda inválida')
    if (f.cupons.length) {
      if (!clienteId) e.push('Para usar o cashback, selecione o cliente dono do cupom (“Já é cliente”)')
      else if (f.cupons.some((c) => c.cliente_id !== clienteId)) e.push('Há cupom de cashback de outro cliente. Remova o cupom ou troque o cliente.')
      if (cbUsado <= 0) e.push('O valor da compra é baixo demais para usar o cashback')
    }
    if (f.modoCli === 'novo' && lerNascimento(f.novo.nasc, hoje) === 'erro') e.push('Aniversário inválido (use dia/mês, ex.: 15/03)')
    if (f.modoCli === 'existente' && f.nascExistente && lerNascimento(f.nascExistente, hoje) === 'erro') e.push('Aniversário inválido (use dia/mês, ex.: 15/03)')
    return e
  }

  function revisar() {
    const e = validar()
    setErros(e)
    if (e.length) {
      setTimeout(() => errosRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
      return
    }
    setConfirmar(true)
  }

  async function salvar() {
    setSalvando(true)
    try {
      const nascNovo = lerNascimento(f.novo.nasc, hoje)
      const nascExist = lerNascimento(f.nascExistente, hoje)
      const { nasc: _n, ...novoSemNasc } = f.novo
      const cliente =
        f.modoCli === 'existente' && f.cliente ? { id: f.cliente.id, ...(nascExist && nascExist !== 'erro' && !f.cliente.nasc_dia ? nascExist : {}) }
        : f.modoCli === 'novo' ? { cadastrar: true, ...novoSemNasc, nome: f.novo.nome.trim(), ...(nascNovo && nascNovo !== 'erro' ? nascNovo : {}) }
        : f.nomeAvulso.trim() ? { cadastrar: false, nome: f.nomeAvulso.trim() } : null
      const r = await rpc<Resultado>('registrar_venda', {
        p_venda: {
          vendedor_id: f.vendedorId,
          data: f.data,
          itens: f.itens.map((i) => ({
            produto_id: i.produto_id, produto_nome: i.produto_nome, tamanho: i.tamanho, quantidade: i.quantidade,
            valor_unit: i.brinde ? 0 : lerDinheiro(i.valor), brinde: !!i.brinde,
          })),
          desconto,
          forma_pagamento: f.forma,
          parcelas: f.forma === 'Crédito parcelado' ? Number(f.parcelas) : null,
          observacoes: f.obs,
          cliente,
          cupons: f.modoCli === 'existente' ? f.cupons.map((c) => c.codigo) : [],
          ajuste: f.ajusteOn
            ? { peca: f.ajuste.peca, servicos: f.ajuste.servicos, descricao: f.ajuste.descricao, data_cliente: f.ajuste.data_cliente, data_alfaiate: f.ajuste.data_alfaiate || null, enviado: f.ajuste.enviado }
            : null,
        },
      })
      localStorage.removeItem(RASCUNHO)
      setResultado({ ...r, dataEntrega: f.ajusteOn ? f.ajuste.data_cliente : undefined })
      setConfirmar(false)
      toast(`Venda #${r.numero} registrada!`)
      if (f.ajusteOn) recarregarAjustes()
      recarregarContadores()
      window.scrollTo(0, 0)
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }

  function novaVenda() {
    setF(formVazio(hoje))
    setResultado(null)
    setErros([])
    window.scrollTo(0, 0)
  }

  if (resultado) {
    return <Sucesso r={resultado} novaVenda={novaVenda} />
  }

  return (
    <div className="pagina pagina-estreita com-rodape-fixo">
      <div className="pag-cab">
        <div className="pag-cab-txt">
          <h1>Nova venda</h1>
          <p className="muted">Preencha os passos abaixo</p>
        </div>
        {(f.vendedorId || f.itens.length > 0) && (
          <Botao variante="fantasma" tam="p" onClick={novaVenda}>Limpar</Botao>
        )}
      </div>

      <Passo n={1} titulo="Vendedor">
        {vendAtivos.length === 0 ? (
          <p className="muted">Nenhum vendedor ativo. Cadastre em <a href="#/equipe">Equipe</a>.</p>
        ) : (
          <Chips colunas={2} opcoes={vendAtivos.map((v) => ({ v: v.id, r: v.nome }))} valor={f.vendedorId} onChange={(v) => up({ vendedorId: v })} />
        )}
      </Passo>

      <Passo n={2} titulo="Peças" extra={pecas > 0 ? <Selo>{pecas} {pecas === 1 ? 'peça' : 'peças'}</Selo> : undefined}>
        <div className="itens">
          {f.itens.map((i, n) => {
            const v = lerDinheiro(i.valor)
            const abaixo = !i.brinde && i.minimo != null && v !== null && v < i.minimo
            const pi = i.produto_id && !i.brinde ? promos.find((p) => p.produto.id === i.produto_id) : undefined
            const ultimoDoProduto = !!pi && f.itens.filter((x) => x.produto_id === i.produto_id && !x.brinde).slice(-1)[0]?.key === i.key
            const prodGrade = gradeDoProduto(i.categoria, i.produto_nome)
            return (
              <div key={i.key} className="item-bloco">
                <div className={cx('item', i.brinde && 'item-brinde')}>
                  <div className="item-topo">
                    <span className="item-n">{n + 1}</span>
                    <strong className="item-nome">{i.produto_nome}</strong>
                    {i.brinde && <Selo cor="ok">brinde</Selo>}
                    <button className="icone-btn" aria-label="Remover peça" onClick={() => up({ itens: f.itens.filter((x) => x.key !== i.key) })}>
                      <Icone nome="lixo" tam={18} />
                    </button>
                  </div>
                  <Campo rotulo="Tamanho" opcional>
                    <SeletorTamanho valor={i.tamanho} onChange={(t) => upItem(i.key, { tamanho: t })} grade={prodGrade} />
                  </Campo>
                  <div className="item-campos item-campos-2">
                    <Campo rotulo="Qtd.">
                      <div className="stepper">
                        <button type="button" aria-label="Menos" onClick={() => upItem(i.key, { quantidade: Math.max(1, i.quantidade - 1) })}><Icone nome="menos" tam={16} /></button>
                        <span>{i.quantidade}</span>
                        <button type="button" aria-label="Mais" onClick={() => upItem(i.key, { quantidade: Math.min(99, i.quantidade + 1) })}><Icone nome="plus" tam={16} /></button>
                      </div>
                    </Campo>
                    {i.brinde ? (
                      <Campo rotulo="Valor (un.)">
                        <span className="valor-gratis">Grátis</span>
                      </Campo>
                    ) : (
                      <Campo rotulo="Valor (un.)">
                        <div className="input-prefixo">
                          <span>R$</span>
                          <input inputMode="decimal" value={i.valor} onChange={(e) => upItem(i.key, { valor: e.target.value.replace(/[^\d.,]/g, '') })} placeholder="0,00" />
                        </div>
                      </Campo>
                    )}
                  </div>
                  {!i.brinde && (i.preco != null || i.minimo != null) && (
                    <p className="muted mini preco-dica">
                      {i.preco != null && <span>Tabela {dinheiro(i.preco)}{v !== null && i.preco > 0 && v < i.preco ? ` · ${Math.round((1 - v / i.preco) * 1000) / 10}% abaixo` : ''}</span>}
                      {i.minimo != null && <span>· mínimo {dinheiro(i.minimo)}</span>}
                      {v !== null && i.preco != null && v !== i.preco && (
                        <button type="button" className="link mini" onClick={() => upItem(i.key, { valor: valorTexto(i.preco!) })}>usar preço de tabela</button>
                      )}
                    </p>
                  )}
                  {abaixo && <p className="erro-txt mini"><Icone nome="alerta" tam={13} /> Abaixo do preço mínimo ({dinheiro(i.minimo!)}). Confira antes de registrar.</p>}
                  {i.brinde && <p className="muted mini">Promoção: sai como peça vendida (dá baixa), mas o cliente não paga.</p>}
                  {i.quantidade > 1 && v !== null && !i.brinde && (
                    <p className="muted mini item-sub">{i.quantidade} × {dinheiro(v)} = {dinheiro(v * i.quantidade)}</p>
                  )}
                </div>
                {pi && ultimoDoProduto && <AvisoPromo pi={pi} addBrinde={() => addBrinde(pi)} />}
              </div>
            )
          })}
          <Botao bloco icone="plus" onClick={() => setEscolherProduto(true)} className="btn-tracejado">
            {f.itens.length ? 'Adicionar outra peça' : 'Adicionar peça'}
          </Botao>
        </div>
      </Passo>

      <Passo n={3} titulo="Cliente">
        <p className="muted mini">O cliente quer fazer o cadastro? (com cadastro, ele entra na lista do vendedor e recebe avisos pelo WhatsApp)</p>
        <Segmentos<ModoCli>
          opcoes={[{ v: 'novo', r: 'Novo cadastro' }, { v: 'existente', r: 'Já é cliente' }, { v: 'sem', r: 'Sem cadastro' }]}
          valor={f.modoCli as ModoCli}
          onChange={(v) => up({ modoCli: v })}
        />
        {f.modoCli === 'existente' && (
          <>
            <BuscaCliente selecionado={f.cliente} onSelect={(c) => up({ cliente: c, nascExistente: '', cupons: f.cupons.filter((x) => x.cliente_id === c?.id) })} />
            {f.cliente && !f.cliente.nasc_dia && (
              <Campo rotulo="Aniversário" opcional dica="Este cliente ainda não tem aniversário cadastrado. Ex.: 15/03 ou 15/03/1990">
                <input inputMode="numeric" value={f.nascExistente} onChange={(e) => up({ nascExistente: mascaraNascimento(e.target.value) })} placeholder="DD/MM" maxLength={10} />
              </Campo>
            )}
            {f.cliente?.nasc_dia && <p className="muted mini"><Icone nome="bolo" tam={13} /> Aniversário: {textoNascimento(f.cliente.nasc_dia, f.cliente.nasc_mes)}</p>}
            {f.cliente && <MedidasCliente cliente={f.cliente} aoSalvar={(c) => up({ cliente: c })} />}
          </>
        )}
        {f.modoCli === 'novo' && <FormNovoCliente novo={f.novo} up={upNovo} usarExistente={(c) => up({ modoCli: 'existente', cliente: c })} />}
        {f.modoCli === 'sem' && (
          <Campo rotulo="Nome do cliente" opcional dica="Fica só registrado nesta venda.">
            <input value={f.nomeAvulso} onChange={(e) => up({ nomeAvulso: e.target.value })} maxLength={80} autoCapitalize="words" />
          </Campo>
        )}
      </Passo>

      <Passo n={4} titulo="Pagamento">
        <Chips colunas={2} opcoes={FORMAS_PAGAMENTO.map((x) => ({ v: x, r: x }))} valor={f.forma} onChange={(v) => up({ forma: v })} />
        {f.forma === 'Crédito parcelado' && (
          <Campo rotulo="Parcelas">
            <select value={f.parcelas} onChange={(e) => up({ parcelas: e.target.value })}>
              {Array.from({ length: 11 }, (_, k) => k + 2).map((n) => (
                <option key={n} value={n}>{n}x {total > 0 ? `de ${dinheiro(total / n)}` : ''}</option>
              ))}
            </select>
          </Campo>
        )}
        <Campo rotulo="Desconto" opcional>
          <div className="input-prefixo">
            <span>R$</span>
            <input inputMode="decimal" value={f.desconto} onChange={(e) => up({ desconto: e.target.value.replace(/[^\d.,]/g, '') })} placeholder="0,00" />
          </div>
        </Campo>
        <CampoCupom f={f} up={up} base={base} cbMax={cbMax} cbUsado={cbUsado} cbSobra={cbSobra} />
        <div className="totais">
          {(desconto > 0 || cbUsado > 0) && <div><span className="muted">Subtotal</span><span>{dinheiro(subtotal)}</span></div>}
          {desconto > 0 && <div><span className="muted">Desconto</span><span>− {dinheiro(desconto)}</span></div>}
          {cbUsado > 0 && <div className="totais-cb"><span>Cashback</span><span>− {dinheiro(cbUsado)}</span></div>}
          <div className="totais-total"><span>{cbUsado > 0 ? 'Cliente paga' : 'Total'}</span><strong>{dinheiro(total)}</strong></div>
        </div>
        {cbUsado > 0 && <p className="muted mini"><Icone nome="presente" tam={13} /> Compra paga com cashback não gera cashback novo.</p>}
        {cbGanho > 0 && <p className="muted mini"><Icone nome="presente" tam={13} /> Com esta compra o cliente ganha <b>{dinheiro(cbGanho)}</b> de cashback ({config.cashback_pct}%).</p>}
        {deltaElegivel && <p className="muted mini"><Icone nome="dinheiro" tam={13} /> Venda no {f.forma} no preço de tabela: conta para a guelta do vendedor ({config.delta_pct}%).</p>}
        {formaGuelta && total > 0 && !deltaElegivel && (abaixoTabela || desconto > 0) && (
          <p className="aviso-suave mini"><Icone nome="dinheiro" tam={13} /> {abaixoTabela ? 'Peça abaixo do preço de tabela' : 'Venda com desconto'}: não conta para a guelta (guelta só no preço cheio, no {config.delta_formas.join(' / ')}).</p>
        )}
      </Passo>

      <Passo n={5} titulo="Ajuste / alfaiataria">
        <Alternar ligado={f.ajusteOn} onChange={(v) => {
          const pecaAj = f.itens.find((i) => i.ajustavel)
          up({
            ajusteOn: v,
            ...(v && (f.modoCli === 'sem' || !f.modoCli) ? { modoCli: 'novo' as ModoCli } : {}),
            ...(v && pecaAj && !f.ajuste.servicos.length ? { ajuste: { ...f.ajuste, peca: pecaDoProduto(pecaAj.produto_nome) } } : {}),
          })
        }} rotulo="Precisa de ajuste?" sub="Barra, punho, cós… o sistema avisa o dia de pegar no alfaiate" />
        {!f.ajusteOn && f.itens.some((i) => i.ajustavel) && (
          <p className="aviso-suave mini"><Icone nome="tesoura" tam={14} /> Essa venda tem peça de alfaiataria. Precisa de ajuste?</p>
        )}
        {f.ajusteOn && <FormAjuste a={f.ajuste} up={upAj} hoje={hoje} definirDataCliente={definirDataCliente} />}
      </Passo>

      <Passo n={6} titulo="Detalhes">
        <div className="grade-campos">
          <Campo rotulo="Data da venda" dica={f.data !== hoje ? `Venda lançada com data de ${diaSemana(f.data, true)}` : 'Hoje'}>
            <input type="date" value={f.data} max={hoje} onChange={(e) => up({ data: e.target.value || hoje })} />
          </Campo>
        </div>
        <Campo rotulo="Observações" opcional>
          <textarea value={f.obs} onChange={(e) => up({ obs: e.target.value })} rows={2} maxLength={500} />
        </Campo>
      </Passo>

      {erros.length > 0 && (
        <div className="erro-box erro-lista" ref={errosRef}>
          <Icone nome="alerta" />
          <ul>{erros.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}

      <div className="rodape-fixo">
        <div className="rodape-total">
          <span className="muted">{pecas} {pecas === 1 ? 'peça' : 'peças'}</span>
          <strong>{dinheiro(total)}</strong>
        </div>
        <Botao variante="primario" tam="g" onClick={revisar}>Revisar venda</Botao>
      </div>

      <EscolherProduto aberta={escolherProduto} fechar={() => setEscolherProduto(false)} produtos={produtos} escolher={addProduto} />

      <Folha aberta={confirmar} fechar={() => setConfirmar(false)} titulo="Confirmar venda"
        rodape={<div className="linha-btns"><Botao onClick={() => setConfirmar(false)}>Corrigir</Botao><Botao variante="primario" carregando={salvando} onClick={salvar}>Registrar venda</Botao></div>}>
        <dl className="resumo">
          <div><dt>Vendedor</dt><dd>{vendedor?.nome}</dd></div>
          <div><dt>Data</dt><dd>{dataBR(f.data)}{f.data !== hoje && <Selo cor="alerta">não é hoje</Selo>}</dd></div>
          <div><dt>Cliente</dt><dd>{f.modoCli === 'existente' ? f.cliente?.nome : f.modoCli === 'novo' ? `${f.novo.nome} · ${f.novo.whatsapp}` : f.nomeAvulso || 'Sem cadastro'}</dd></div>
          <div><dt>Pagamento</dt><dd>{f.forma}{f.forma === 'Crédito parcelado' ? ` em ${f.parcelas}x` : ''}</dd></div>
        </dl>
        <ul className="resumo-itens">
          {f.itens.map((i) => (
            <li key={i.key}><span>{i.quantidade}× {i.produto_nome}{i.tamanho ? ` (${i.tamanho})` : ''}{i.brinde ? ' · brinde' : ''}</span><span>{i.brinde ? 'Grátis' : dinheiro((lerDinheiro(i.valor) || 0) * i.quantidade)}</span></li>
          ))}
          {desconto > 0 && <li><span>Desconto</span><span>− {dinheiro(desconto)}</span></li>}
          {cbUsado > 0 && <li><span>Cashback ({f.cupons.map((c) => c.codigo).join(', ')})</span><span>− {dinheiro(cbUsado)}</span></li>}
          <li className="resumo-total"><span>{cbUsado > 0 ? 'Cliente paga' : 'Total'}</span><strong>{dinheiro(total)}</strong></li>
        </ul>
        {f.ajusteOn && (
          <div className="aviso-suave">
            <b>Ajuste:</b> {f.ajuste.peca} — {[...f.ajuste.servicos, f.ajuste.descricao].filter(Boolean).join(', ')}<br />
            Pegar no alfaiate: <b>{dataCurta(f.ajuste.data_alfaiate || maxData(hoje, somarDias(f.ajuste.data_cliente, -1)))}</b> · Cliente: <b>{dataCurta(f.ajuste.data_cliente)}</b>
          </div>
        )}
        {cbSobra > 0 && <p className="aviso-suave mini"><Icone nome="cupom" tam={14} /> Sobram {dinheiro(cbSobra)} de cashback: o cliente recebe um cupom novo com esse valor.</p>}
        {cbUsado > 0 && <p className="muted mini">Os cupons usados serão cortados e não valem mais.</p>}
        {f.itens.some((i) => !i.brinde && i.minimo != null && (lerDinheiro(i.valor) ?? 0) < i.minimo) && (
          <p className="erro-txt mini"><Icone nome="alerta" tam={13} /> Há peça abaixo do preço mínimo.</p>
        )}
        {f.itens.some((i) => i.brinde) && <p className="muted mini"><Icone nome="presente" tam={13} /> Peças de brinde saem com valor zero e contam como peças vendidas.</p>}
        {total === 0 && <p className="erro-txt">Atenção: o total da venda está R$ 0,00.</p>}
      </Folha>
    </div>
  )
}

function maxData(a: string, b: string) {
  return a > b ? a : b
}
function pecaDoProduto(nome: string) {
  const n = nome.toLowerCase()
  if (n.includes('terno')) return 'Terno'
  if (n.includes('calça')) return 'Calça'
  if (n.includes('paletó') || n.includes('blazer')) return 'Paletó / Blazer'
  if (n.includes('camisa')) return 'Camisa'
  if (n.includes('conjunto')) return 'Conjunto'
  return 'Terno'
}

function proximoDia(hoje: string, diaSemanaAlvo: number) {
  for (let i = 1; i <= 7; i++) {
    const d = somarDias(hoje, i)
    if (new Date(d + 'T12:00:00Z').getUTCDay() === diaSemanaAlvo) return d
  }
  return somarDias(hoje, 7)
}

export function FormAjuste({ a, up, hoje, definirDataCliente, edicao }: { a: AjusteForm; up: (p: Partial<AjusteForm>) => void; hoje: string; definirDataCliente: (d: string) => void; edicao?: boolean }) {
  const rapidas = [
    { r: 'Amanhã', d: somarDias(hoje, 1) },
    { r: 'Em 2 dias', d: somarDias(hoje, 2) },
    { r: `Sábado ${dataBR(proximoDia(hoje, 6), false)}`, d: proximoDia(hoje, 6) },
    { r: 'Em 7 dias', d: somarDias(hoje, 7) },
  ]
  const prazoAlf = a.data_alfaiate ? diffDias(a.data_alfaiate, hoje) : null
  return (
    <div className="form-ajuste">
      <Campo rotulo="Peça">
        <Chips colunas={3} opcoes={PECAS_AJUSTE.map((x) => ({ v: x, r: x }))} valor={a.peca} onChange={(v) => up({ peca: v })} />
      </Campo>
      <Campo rotulo="O que será ajustado">
        <Chips multi colunas={2} opcoes={SERVICOS_AJUSTE.map((x) => ({ v: x, r: x }))} valor={a.servicos}
          onChange={(v) => up({ servicos: a.servicos.includes(v) ? a.servicos.filter((s) => s !== v) : [...a.servicos, v] })} />
      </Campo>
      <Campo rotulo="Detalhes do ajuste" opcional dica="Ex.: barra 2 cm, sem dobra; manga 1,5 cm">
        <textarea value={a.descricao} onChange={(e) => up({ descricao: e.target.value })} rows={2} maxLength={500} />
      </Campo>
      <Campo rotulo="Para quando o cliente precisa?">
        <div className="chips chips-grade" style={{ '--cols': 2 } as React.CSSProperties}>
          {rapidas.map((x) => (
            <button type="button" key={x.r} className={cx('chip', a.data_cliente === x.d && 'chip-on')} onClick={() => definirDataCliente(x.d)}>{x.r}</button>
          ))}
        </div>
        <input type="date" value={a.data_cliente} min={hoje} onChange={(e) => e.target.value && definirDataCliente(e.target.value)} />
      </Campo>
      {a.data_cliente && (
        <p className="muted mini">Cliente precisa: <b>{dataCurta(a.data_cliente)}</b> ({relativo(a.data_cliente, hoje)})</p>
      )}
      <Campo rotulo="Pegar no alfaiate em" dica={a.data_alfaiate ? `${dataCurta(a.data_alfaiate)} (${relativo(a.data_alfaiate, hoje)}) — por padrão, 1 dia antes da entrega` : 'Escolha primeiro a data do cliente'}>
        <input type="date" value={a.data_alfaiate} min={hoje} max={a.data_cliente || undefined} disabled={!a.data_cliente}
          onChange={(e) => e.target.value && up({ data_alfaiate: e.target.value, alfaiateManual: true })} />
      </Campo>
      {prazoAlf !== null && prazoAlf <= 0 && a.data_cliente && <p className="aviso-suave mini">Prazo curto: o alfaiate precisa entregar hoje.</p>}
      {!edicao && <Alternar ligado={a.enviado} onChange={(v) => up({ enviado: v })} rotulo="Já foi entregue ao alfaiate?" sub="Se não, fica como “aguardando envio”" />}
    </div>
  )
}

export function EscolherProduto({ aberta, fechar, produtos, escolher, titulo = 'Escolher peça' }: { aberta: boolean; fechar: () => void; produtos: Produto[]; escolher: (p: Produto | null, nome?: string) => void; titulo?: string }) {
  const [busca, setBusca] = useState('')
  useEffect(() => { if (aberta) setBusca('') }, [aberta])
  const ativos = produtos.filter((p) => p.ativo && p.nome.toLowerCase().includes(busca.toLowerCase().trim()))
  const grupos = useMemo(() => {
    const g: Record<string, Produto[]> = {}
    ativos.forEach((p) => (g[p.categoria] ||= []).push(p))
    return Object.entries(g)
  }, [ativos])
  return (
    <Folha aberta={aberta} fechar={fechar} titulo={titulo}>
      <Busca valor={busca} onChange={setBusca} placeholder="Buscar produto…" />
      {grupos.map(([cat, lista]) => (
        <div key={cat} className="grupo-prod">
          <h3>{cat}</h3>
          {lista.map((p) => (
            <button key={p.id} className="opcao" onClick={() => escolher(p)}>
              <span>{p.nome}</span>
              {p.promo_leve && <Selo cor="ok">leve {p.promo_leve} pague {p.promo_pague}</Selo>}
              {p.ajustavel && <Selo cor="info">ajuste</Selo>}
              {p.preco != null && <span className="opcao-preco">{dinheiro(p.preco)}</span>}
              <Icone nome="plus" tam={18} />
            </button>
          ))}
        </div>
      ))}
      {busca.trim() && (
        <button className="opcao opcao-livre" onClick={() => escolher(null, busca.trim())}>
          <span>Usar “{busca.trim()}” (produto fora da lista)</span>
          <Icone nome="plus" tam={18} />
        </button>
      )}
      {!grupos.length && !busca && <Vazio titulo="Nenhum produto ativo" texto="Cadastre produtos em Mais › Produtos." />}
    </Folha>
  )
}

export function BuscaCliente({ selecionado, onSelect }: { selecionado: Cliente | null; onSelect: (c: Cliente | null) => void }) {
  const [busca, setBusca] = useState('')
  const [lista, setLista] = useState<Cliente[]>([])
  const [buscando, setBuscando] = useState(false)
  useEffect(() => {
    const q = busca.trim()
    if (q.length < 2) { setLista([]); return }
    setBuscando(true)
    const t = setTimeout(async () => {
      try { setLista((await rpc<Cliente[]>('listar_clientes', { p_busca: q, p_vendedor_id: null })).slice(0, 8)) } catch { setLista([]) }
      finally { setBuscando(false) }
    }, 300)
    return () => clearTimeout(t)
  }, [busca])

  if (selecionado) {
    return (
      <div className="cli-sel">
        <span className="avatar">{selecionado.nome[0]}</span>
        <div className="cli-sel-txt">
          <strong>{selecionado.nome}</strong>
          <span className="muted">{foneBR(selecionado.whatsapp)}{selecionado.vendedor_nome ? ` · ${selecionado.vendedor_nome}` : ''}</span>
        </div>
        <Botao tam="p" variante="fantasma" onClick={() => onSelect(null)}>Trocar</Botao>
      </div>
    )
  }
  return (
    <div className="busca-cli">
      <Busca valor={busca} onChange={setBusca} placeholder="Nome ou WhatsApp do cliente" />
      {buscando && <p className="muted mini">Buscando…</p>}
      {!buscando && busca.trim().length >= 2 && lista.length === 0 && <p className="muted mini">Nenhum cliente encontrado. Use “Novo cadastro”.</p>}
      {lista.map((c) => (
        <button key={c.id} className="opcao" onClick={() => onSelect(c)}>
          <span className="opcao-txt"><b>{c.nome}</b><small className="muted">{foneBR(c.whatsapp)}{c.vendedor_nome ? ` · ${c.vendedor_nome}` : ''}</small></span>
          <Icone nome="direita" tam={18} />
        </button>
      ))}
    </div>
  )
}

function FormNovoCliente({ novo, up, usarExistente }: { novo: NovoCli; up: (p: Partial<NovoCli>) => void; usarExistente: (c: Cliente) => void }) {
  const [existente, setExistente] = useState<Cliente | null>(null)
  const [maisCampos, setMaisCampos] = useState(!!(novo.tam_camisa || novo.tam_calca || novo.tam_paleto || novo.tam_sapato || novo.observacoes))
  useEffect(() => {
    setExistente(null)
    if (!foneValido(novo.whatsapp)) return
    const dig = novo.whatsapp.replace(/\D/g, '')
    const t = setTimeout(async () => {
      try {
        const r = await rpc<Cliente[]>('listar_clientes', { p_busca: dig, p_vendedor_id: null })
        const alvo = r.find((c) => (c.whatsapp || '').endsWith(dig))
        setExistente(alvo || null)
      } catch { /* ignora */ }
    }, 350)
    return () => clearTimeout(t)
  }, [novo.whatsapp])

  return (
    <div className="form">
      <Campo rotulo="Nome completo">
        <input value={novo.nome} onChange={(e) => up({ nome: e.target.value })} autoCapitalize="words" maxLength={80} autoComplete="off" />
      </Campo>
      <Campo rotulo="WhatsApp" erro={novo.whatsapp && !foneValido(novo.whatsapp) && novo.whatsapp.replace(/\D/g, '').length >= 10 ? 'Número inválido' : null}>
        <input type="tel" inputMode="tel" value={novo.whatsapp} onChange={(e) => up({ whatsapp: mascaraFone(e.target.value) })} placeholder="(11) 98765-4321" autoComplete="off" />
      </Campo>
      <Campo rotulo="Aniversário" opcional erro={novo.nasc && lerNascimento(novo.nasc) === 'erro' ? 'Data inválida' : null}
        dica="Dia e mês (ano se quiser). Ex.: 15/03 ou 15/03/1990 — no dia, o sistema lembra de mandar os parabéns">
        <input inputMode="numeric" value={novo.nasc} onChange={(e) => up({ nasc: mascaraNascimento(e.target.value) })} placeholder="DD/MM" maxLength={10} autoComplete="off" />
      </Campo>
      {existente && (
        <div className="aviso-suave">
          Este WhatsApp já é de <b>{existente.nome}</b>.{' '}
          <Botao tam="p" onClick={() => usarExistente(existente)}>Usar esse cliente</Botao>
        </div>
      )}
      {!maisCampos ? (
        <button type="button" className="link" onClick={() => setMaisCampos(true)}>+ Tamanhos e observações (opcional)</button>
      ) : (
        <>
          <CamposTamanho v={novo} up={up} />
          <Campo rotulo="Observações" opcional>
            <textarea value={novo.observacoes} onChange={(e) => up({ observacoes: e.target.value })} rows={2} maxLength={500} placeholder="Preferências, estilo, ocasião…" />
          </Campo>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Cupom de cashback no pagamento
function CampoCupom({ f, up, base, cbMax, cbUsado, cbSobra }: {
  f: Form; up: (p: Partial<Form>) => void; base: number; cbMax: number; cbUsado: number; cbSobra: number
}) {
  const { config, hoje } = useApp()
  const toast = useToast()
  const [codigo, setCodigo] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [aberto, setAberto] = useState(f.cupons.length > 0)
  const [extra, setExtra] = useState<{ codigos: string[]; valor: number; cliente_id: string } | null>(null)
  const cliSel = f.modoCli === 'existente' ? f.cliente : null
  const saldoCli = cliSel?.cashback || 0

  async function aplicar(cod: string, silencioso = false): Promise<CupomConsulta | null> {
    const c = cod.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (!c) return null
    if (f.cupons.some((x) => x.codigo === c)) {
      if (!silencioso) toast('Esse cupom já está na venda', 'info')
      return null
    }
    const r = await rpc<CupomConsulta>('consultar_cupom', { p_codigo: c })
    if (r.situacao === 'usado') throw new Error(`O cupom ${r.codigo} já foi usado${r.usado_em ? ` em ${dataBR(r.usado_em.slice(0, 10))}` : ''}${r.venda_uso_numero ? ` (venda #${r.venda_uso_numero})` : ''}.`)
    if (r.situacao === 'cancelado') throw new Error(`O cupom ${r.codigo} foi cancelado.`)
    if (r.situacao === 'expirado') throw new Error(`O cupom ${r.codigo} venceu em ${dataBR(r.expira_em)}.`)
    return r
  }

  async function adicionar() {
    setBuscando(true)
    try {
      const r = await aplicar(codigo)
      if (!r) return
      if (cliSel && cliSel.id !== r.cliente_id) throw new Error(`O cupom ${r.codigo} é de ${r.cliente.nome}, não de ${cliSel.nome}.`)
      if (f.modoCli !== 'existente' || !cliSel) {
        toast(`Cliente ${r.cliente.nome} selecionado pelo cupom`, 'info')
      }
      const novos = [...f.cupons.filter((x) => x.cliente_id === r.cliente_id), { codigo: r.codigo, valor: Number(r.valor), expira_em: r.expira_em, cliente_id: r.cliente_id }]
      up({ modoCli: 'existente', cliente: cliSel && cliSel.id === r.cliente_id ? cliSel : { ...r.cliente, cashback: r.cliente_cashback.valor }, cupons: novos })
      setCodigo('')
      const outros = r.cliente_cashback.codigos.filter((x) => !novos.some((n) => n.codigo === x))
      const valorOutros = Math.round((r.cliente_cashback.valor - novos.reduce((t, n) => t + n.valor, 0)) * 100) / 100
      setExtra(outros.length && valorOutros > 0 ? { codigos: outros, valor: valorOutros, cliente_id: r.cliente_id } : null)
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setBuscando(false)
    }
  }

  async function usarTodos(codigos: string[]) {
    setBuscando(true)
    try {
      const novos = [...f.cupons]
      for (const c of codigos) {
        const r = await aplicar(c, true)
        if (r && (!cliSel || r.cliente_id === cliSel.id) && !novos.some((n) => n.codigo === r.codigo)) {
          novos.push({ codigo: r.codigo, valor: Number(r.valor), expira_em: r.expira_em, cliente_id: r.cliente_id })
        }
      }
      up({ cupons: novos })
      setExtra(null)
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setBuscando(false)
    }
  }

  async function usarSaldoDoCliente() {
    if (!cliSel) return
    setBuscando(true)
    try {
      const d = await rpc<{ cashback: { codigos: string[] } }>('cliente_detalhe', { p_id: cliSel.id })
      setBuscando(false)
      await usarTodos(d.cashback.codigos)
      setAberto(true)
    } catch (e) {
      toast((e as Error).message, 'erro')
      setBuscando(false)
    }
  }

  const remover = (cod: string) => up({ cupons: f.cupons.filter((c) => c.codigo !== cod) })

  if (!aberto && !f.cupons.length) {
    return (
      <div className="cb-entrada">
        {saldoCli > 0 && (
          <div className="aviso-suave cb-aviso">
            <Icone nome="cupom" tam={16} />
            <span><b>{cliSel?.nome.split(' ')[0]}</b> tem <b>{dinheiro(saldoCli)}</b> de cashback. Quer usar agora ou continuar acumulando? Se não usar, o cashback desta compra soma ao saldo e a validade de tudo é renovada.</span>
            <Botao tam="p" carregando={buscando} onClick={usarSaldoDoCliente}>Usar</Botao>
          </div>
        )}
        <button type="button" className="link" onClick={() => setAberto(true)}><Icone nome="cupom" tam={15} /> Cliente tem cupom de cashback?</button>
      </div>
    )
  }

  return (
    <div className="cb-box">
      <Campo rotulo="Cupom de cashback" dica={`O cashback paga até ${limiteCashback(config)} da compra${base > 0 ? ` (nesta: até ${dinheiro(cbMax)})` : ''}`}>
        <div className="cb-linha">
          <input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="Ex.: MW7K2QX" autoCapitalize="characters"
            autoComplete="off" spellCheck={false} maxLength={20} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), adicionar())} />
          <Botao carregando={buscando} disabled={!codigo.trim()} onClick={adicionar}>Aplicar</Botao>
        </div>
      </Campo>
      {f.cupons.map((c) => (
        <div key={c.codigo} className="cb-cupom">
          <CodigoCupom codigo={c.codigo} />
          <span className="muted mini">{c.expira_em ? `vale até ${dataBR(c.expira_em)}` : 'não vence'}{c.expira_em && diffDias(c.expira_em, hoje) <= 7 ? ' ⚠️' : ''}</span>
          <b>{dinheiro(c.valor)}</b>
          <button type="button" className="icone-btn" aria-label="Remover cupom" onClick={() => remover(c.codigo)}><Icone nome="fechar" tam={16} /></button>
        </div>
      ))}
      {extra && (
        <div className="aviso-suave cb-aviso">
          <span>O cliente tem mais {extra.codigos.length === 1 ? '1 cupom' : `${extra.codigos.length} cupons`} ({dinheiro(extra.valor)}). Juntar nesta compra?</span>
          <Botao tam="p" carregando={buscando} onClick={() => usarTodos(extra.codigos)}>Juntar</Botao>
        </div>
      )}
      {f.cupons.length > 0 && base > 0 && cbUsado < f.cupons.reduce((t, c) => t + c.valor, 0) && (
        <p className="aviso-suave mini">
          Limite de {limiteCashback(config)}: abate {dinheiro(cbUsado)} agora. Os {dinheiro(cbSobra)} restantes viram um cupom novo para a próxima compra.
        </p>
      )}
      {f.cupons.length > 0 && base === 0 && <p className="muted mini">Adicione as peças para calcular o cashback.</p>}
      {!f.cupons.length && <button type="button" className="link mini" onClick={() => setAberto(false)}>Não vai usar cashback</button>}
    </div>
  )
}

// ---------------------------------------------------------------- Tela de sucesso
function Sucesso({ r, novaVenda }: { r: Resultado; novaVenda: () => void }) {
  const { config } = useApp()
  const [enviados, setEnviados] = useState<Record<string, boolean>>({})
  const cli = r.cliente
  const marcar = async (c: Cupom) => {
    setEnviados((x) => ({ ...x, [c.id]: true }))
    try { await rpc('marcar_cupom_enviado', { p_id: c.id }) } catch { /* o WhatsApp já abriu */ }
  }
  const wa = cli?.whatsapp && !r.cupom ? linkWhatsApp(cli.whatsapp, msgObrigado(cli.nome, r.vendedor_nome)) : null
  return (
    <div className="pagina pagina-estreita">
      <div className="sucesso">
        <div className="sucesso-ic"><Icone nome="check" tam={38} /></div>
        <h1>Venda registrada</h1>
        <p className="muted">#{r.numero} · {dataBR(r.data)} · {r.vendedor_nome}</p>
        <strong className="valor-g">{dinheiro(r.total)}</strong>
        {r.cashback_usado > 0 && <p className="muted mini">{dinheiro(r.subtotal - r.desconto)} − {dinheiro(r.cashback_usado)} de cashback</p>}
        {cli && <p>Cliente: <b>{cli.nome}</b></p>}
        {r.ajuste_numero && r.dataEntrega && (
          <div className="aviso-suave">
            <Icone nome="tesoura" tam={16} /> Ajuste #{r.ajuste_numero} registrado. Entrega ao cliente: <b>{dataCurta(r.dataEntrega)}</b>. O sistema vai avisar quando for dia de pegar no alfaiate.
          </div>
        )}
      </div>

      {r.cupom && cli && (
        <div className="card cb-sucesso">
          <span className="stat-rot">Cashback desta compra</span>
          <div className="cb-sucesso-topo">
            <strong className="valor-g">{dinheiro(r.cupom.valor)}</strong>
            <CodigoCupom codigo={r.cupom.codigo} grande />
          </div>
          <p className="muted mini">{r.cupom.expira_em ? `Válido até ${dataBR(r.cupom.expira_em)}` : 'Não vence'} · paga até {limiteCashback(config)} da próxima compra</p>
          {r.cashback_saldo && r.cashback_saldo.qtd > 1 && Number(r.cashback_saldo.valor) > Number(r.cupom.valor) && (
            <p className="aviso-suave mini cb-acumulado">
              <Icone nome="cupom" tam={14} /> Cashback acumulado: <b>{dinheiro(r.cashback_saldo.valor)}</b> em {r.cashback_saldo.qtd} cupons
              {r.cashback_saldo.expira_em ? <> — validade de tudo renovada até <b>{dataBR(r.cashback_saldo.expira_em)}</b></> : null}.
            </p>
          )}
          {cli.whatsapp ? (
            <EnviarMensagem fone={cli.whatsapp} tam="g" bloco titulo="Mensagem do cupom"
              texto={msgCupom(config, { cliente: cli.nome, vendedor: r.vendedor_nome, codigo: r.cupom.codigo, valor: r.cupom.valor, expira: r.cupom.expira_em, saldo: r.cashback_saldo })}
              rotulo={enviados[r.cupom.id] ? 'Enviar de novo' : 'Enviar cupom no WhatsApp'} onEnviado={() => marcar(r.cupom!)} />
          ) : <p className="muted mini">Cliente sem WhatsApp: passe o código pessoalmente.</p>}
        </div>
      )}
      {r.cupom_saldo && cli && (
        <div className="card cb-sucesso">
          <span className="stat-rot">Sobra do cashback usado</span>
          <div className="cb-sucesso-topo">
            <strong>{dinheiro(r.cupom_saldo.valor)}</strong>
            <CodigoCupom codigo={r.cupom_saldo.codigo} />
          </div>
          {cli.whatsapp && (
            <EnviarMensagem semPrevia fone={cli.whatsapp} tam="p" titulo="Mensagem do saldo"
              texto={msgCashbackLembrete(config, { cliente: cli.nome, vendedor: r.vendedor_nome, codigos: [r.cupom_saldo.codigo], valor: r.cupom_saldo.valor, expira: r.cupom_saldo.expira_em })}
              rotulo={enviados[r.cupom_saldo.id] ? 'Enviado' : 'Enviar saldo'} onEnviado={() => marcar(r.cupom_saldo!)} />
          )}
        </div>
      )}
      {r.delta_elegivel && (
        <p className="aviso-suave mini"><Icone nome="dinheiro" tam={14} /> Venda no {r.forma_pagamento} no preço de tabela: {r.vendedor_nome.split(' ')[0]} pode lançar na Guelta com a foto do comprovante e da boleta.</p>
      )}

      <div className="sucesso-btns">
        {wa && <LinkWhats href={wa} tam="g" bloco>Enviar agradecimento</LinkWhats>}
        <Botao variante="primario" tam="g" bloco icone="plus" onClick={novaVenda}>Nova venda</Botao>
        <Botao tam="g" bloco onClick={() => ir('inicio')}>Ir para o início</Botao>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Promoção leve X, pague Y
function valorTexto(n: number) {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function calcularPromos(itens: ItemForm[], produtos: Produto[]): PromoInfo[] {
  const r: PromoInfo[] = []
  produtos.forEach((p) => {
    if (!p.promo_leve || !p.promo_pague) return
    const meus = itens.filter((i) => i.produto_id === p.id)
    if (!meus.length) return
    const pagas = meus.filter((i) => !i.brinde).reduce((t, i) => t + i.quantidade, 0)
    const brindes = meus.filter((i) => i.brinde).reduce((t, i) => t + i.quantidade, 0)
    const gratis = p.promo_leve - p.promo_pague
    const permitido = Math.floor(pagas / p.promo_pague) * gratis
    const faltam = p.promo_pague - (pagas % p.promo_pague)
    r.push({ produto: p, pagas, brindes, permitido, faltam })
  })
  return r
}

function AvisoPromo({ pi, addBrinde }: { pi: PromoInfo; addBrinde: () => void }) {
  const { promo_leve: leve, promo_pague: pague } = pi.produto
  const pendente = pi.permitido - pi.brindes
  if (pendente > 0) {
    return (
      <div className="promo-box">
        <Icone nome="presente" tam={18} />
        <span><b>Leve {leve}, pague {pague}!</b> Com {pi.pagas} {pi.pagas === 1 ? 'peça paga' : 'peças pagas'}, o cliente ganha {pendente === 1 ? 'mais 1 peça' : `mais ${pendente} peças`} de brinde.</span>
        <Botao tam="p" variante="primario" icone="plus" onClick={addBrinde}>{pendente === 1 ? 'Adicionar brinde' : `Adicionar ${pendente} brindes`}</Botao>
      </div>
    )
  }
  if (pi.brindes === 0 || pi.faltam < pague!) {
    return (
      <p className="muted mini promo-dica"><Icone nome="presente" tam={13} /> Promoção leve {leve}, pague {pague}: {pi.faltam === 1 ? 'mais 1 peça' : `mais ${pi.faltam} peças`} e o cliente ganha {leve! - pague! === 1 ? '1 de brinde' : `${leve! - pague!} de brinde`}.</p>
    )
  }
  return null
}

// ---------------------------------------------------------------- Tamanhos do cliente
type TamCli = { tam_camisa: string; tam_calca: string; tam_paleto: string; tam_sapato: string }
export function CamposTamanho<T extends TamCli>({ v, up }: { v: T; up: (p: Partial<TamCli>) => void }) {
  const campo = (k: keyof TamCli, rot: string, lista: string[]) => (
    <Campo rotulo={rot}>
      <input list={`tam-${k}`} value={v[k]} onChange={(e) => up({ [k]: e.target.value.toUpperCase() } as Partial<TamCli>)} maxLength={10} />
      <datalist id={`tam-${k}`}>{lista.map((t) => <option key={t} value={t} />)}</datalist>
    </Campo>
  )
  return (
    <div className="grade-4">
      {campo('tam_camisa', 'Camisa', TAM_CAMISA)}
      {campo('tam_calca', 'Calça', TAM_NUMERO)}
      {campo('tam_paleto', 'Paletó', TAM_NUMERO)}
      {campo('tam_sapato', 'Sapato', TAM_SAPATO)}
    </div>
  )
}

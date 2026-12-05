import { useEffect, useMemo, useRef, useState } from 'react'
import { rpc } from '../lib/api'
import { ir, useApp, useToast } from '../lib/store'
import { dataBR, dataCurta, diaSemana, dinheiro, diffDias, foneBR, foneValido, lerDinheiro, mascaraFone, relativo, somarDias } from '../lib/format'
import { FORMAS_PAGAMENTO, PECAS_AJUSTE, SERVICOS_AJUSTE, TAMANHOS } from '../lib/constantes'
import { linkWhatsApp, msgObrigado } from '../lib/whatsapp'
import type { Cliente, Produto } from '../lib/types'
import { Alternar, Botao, Busca, Campo, Chips, Folha, LinkWhats, Passo, Segmentos, Selo, Vazio, cx } from '../components/ui'
import { Icone } from '../components/Icone'

interface ItemForm { key: string; produto_id: string | null; produto_nome: string; tamanho: string; quantidade: number; valor: string; ajustavel: boolean }
interface AjusteForm { peca: string; servicos: string[]; descricao: string; data_cliente: string; data_alfaiate: string; alfaiateManual: boolean; enviado: boolean }
interface NovoCli { nome: string; whatsapp: string; tam_camisa: string; tam_calca: string; tam_paleto: string; observacoes: string }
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
}

const RASCUNHO = 'mensuar:rascunho-venda'
const novoKey = () => Math.random().toString(36).slice(2)

function formVazio(hoje: string): Form {
  return {
    vendedorId: null, itens: [], forma: null, parcelas: '2', desconto: '', modoCli: null, cliente: null,
    novo: { nome: '', whatsapp: '', tam_camisa: '', tam_calca: '', tam_paleto: '', observacoes: '' },
    nomeAvulso: '', ajusteOn: false,
    ajuste: { peca: 'Terno', servicos: [], descricao: '', data_cliente: '', data_alfaiate: '', alfaiateManual: false, enviado: false },
    data: hoje, obs: '',
  }
}

interface Resultado { id: string; numero: number; total: number; data: string; vendedor_nome: string; ajuste_numero: number | null; cliente: Cliente | null; dataEntrega?: string }

export function NovaVenda() {
  const { vendedores, produtos, hoje, recarregarAjustes } = useApp()
  const toast = useToast()
  const [f, setF] = useState<Form>(() => {
    try {
      const r = localStorage.getItem(RASCUNHO)
      if (r) {
        const salvo = JSON.parse(r) as Form & { salvoEm?: string }
        if (salvo.salvoEm === hoje) return { ...formVazio(hoje), ...salvo }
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

  const subtotal = f.itens.reduce((s, i) => s + (lerDinheiro(i.valor) || 0) * i.quantidade, 0)
  const desconto = lerDinheiro(f.desconto) || 0
  const total = Math.max(subtotal - desconto, 0)
  const pecas = f.itens.reduce((s, i) => s + i.quantidade, 0)

  function addProduto(p: Produto | null, nomeLivre?: string) {
    const item: ItemForm = { key: novoKey(), produto_id: p?.id || null, produto_nome: p?.nome || nomeLivre || '', tamanho: '', quantidade: 1, valor: '', ajustavel: !!p?.ajustavel }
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
      if (v === null) e.push(`Peça ${n + 1} (${i.produto_nome || 'sem nome'}): informe o valor`)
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
      const cliente =
        f.modoCli === 'existente' && f.cliente ? { id: f.cliente.id }
        : f.modoCli === 'novo' ? { cadastrar: true, ...f.novo, nome: f.novo.nome.trim() }
        : f.nomeAvulso.trim() ? { cadastrar: false, nome: f.nomeAvulso.trim() } : null
      const r = await rpc<Resultado>('registrar_venda', {
        p_venda: {
          vendedor_id: f.vendedorId,
          data: f.data,
          itens: f.itens.map((i) => ({ produto_id: i.produto_id, produto_nome: i.produto_nome, tamanho: i.tamanho, quantidade: i.quantidade, valor_unit: lerDinheiro(i.valor) })),
          desconto,
          forma_pagamento: f.forma,
          parcelas: f.forma === 'Crédito parcelado' ? Number(f.parcelas) : null,
          observacoes: f.obs,
          cliente,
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
    const wa = resultado.cliente?.whatsapp ? linkWhatsApp(resultado.cliente.whatsapp, msgObrigado(resultado.cliente.nome, resultado.vendedor_nome)) : null
    return (
      <div className="pagina pagina-estreita">
        <div className="sucesso">
          <div className="sucesso-ic"><Icone nome="check" tam={38} /></div>
          <h1>Venda registrada</h1>
          <p className="muted">#{resultado.numero} · {dataBR(resultado.data)} · {resultado.vendedor_nome}</p>
          <strong className="valor-g">{dinheiro(resultado.total)}</strong>
          {resultado.cliente && <p>Cliente: <b>{resultado.cliente.nome}</b></p>}
          {resultado.ajuste_numero && resultado.dataEntrega && (
            <div className="aviso-suave">
              <Icone nome="tesoura" tam={16} /> Ajuste #{resultado.ajuste_numero} registrado. Entrega ao cliente: <b>{dataCurta(resultado.dataEntrega)}</b>. O sistema vai avisar quando for dia de pegar no alfaiate.
            </div>
          )}
          <div className="sucesso-btns">
            {wa && <LinkWhats href={wa} tam="g" bloco>Enviar agradecimento</LinkWhats>}
            <Botao variante="primario" tam="g" bloco icone="plus" onClick={novaVenda}>Nova venda</Botao>
            <Botao tam="g" bloco onClick={() => ir('inicio')}>Ir para o início</Botao>
          </div>
        </div>
      </div>
    )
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
          {f.itens.map((i, n) => (
            <div className="item" key={i.key}>
              <div className="item-topo">
                <span className="item-n">{n + 1}</span>
                <strong className="item-nome">{i.produto_nome}</strong>
                <button className="icone-btn" aria-label="Remover peça" onClick={() => up({ itens: f.itens.filter((x) => x.key !== i.key) })}>
                  <Icone nome="lixo" tam={18} />
                </button>
              </div>
              <div className="item-campos">
                <Campo rotulo="Tamanho" opcional>
                  <input list="tamanhos" value={i.tamanho} onChange={(e) => upItem(i.key, { tamanho: e.target.value.toUpperCase() })} maxLength={10} placeholder="M, 42…" />
                </Campo>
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
              {i.quantidade > 1 && lerDinheiro(i.valor) !== null && (
                <p className="muted mini item-sub">{i.quantidade} × {dinheiro(lerDinheiro(i.valor))} = {dinheiro((lerDinheiro(i.valor) || 0) * i.quantidade)}</p>
              )}
            </div>
          ))}
          <datalist id="tamanhos">{TAMANHOS.map((t) => <option key={t} value={t} />)}</datalist>
          <Botao bloco icone="plus" onClick={() => setEscolherProduto(true)} className="btn-tracejado">
            {f.itens.length ? 'Adicionar outra peça' : 'Adicionar peça'}
          </Botao>
        </div>
      </Passo>

      <Passo n={3} titulo="Pagamento">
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
        <div className="totais">
          {desconto > 0 && <div><span className="muted">Subtotal</span><span>{dinheiro(subtotal)}</span></div>}
          {desconto > 0 && <div><span className="muted">Desconto</span><span>− {dinheiro(desconto)}</span></div>}
          <div className="totais-total"><span>Total</span><strong>{dinheiro(total)}</strong></div>
        </div>
      </Passo>

      <Passo n={4} titulo="Cliente">
        <p className="muted mini">O cliente quer fazer o cadastro? (com cadastro, ele entra na lista do vendedor e recebe avisos pelo WhatsApp)</p>
        <Segmentos<ModoCli>
          opcoes={[{ v: 'novo', r: 'Novo cadastro' }, { v: 'existente', r: 'Já é cliente' }, { v: 'sem', r: 'Sem cadastro' }]}
          valor={f.modoCli as ModoCli}
          onChange={(v) => up({ modoCli: v })}
        />
        {f.modoCli === 'existente' && <BuscaCliente selecionado={f.cliente} onSelect={(c) => up({ cliente: c })} />}
        {f.modoCli === 'novo' && <FormNovoCliente novo={f.novo} up={upNovo} usarExistente={(c) => up({ modoCli: 'existente', cliente: c })} />}
        {f.modoCli === 'sem' && (
          <Campo rotulo="Nome do cliente" opcional dica="Fica só registrado nesta venda.">
            <input value={f.nomeAvulso} onChange={(e) => up({ nomeAvulso: e.target.value })} maxLength={80} autoCapitalize="words" />
          </Campo>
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
            <li key={i.key}><span>{i.quantidade}× {i.produto_nome}{i.tamanho ? ` (${i.tamanho})` : ''}</span><span>{dinheiro((lerDinheiro(i.valor) || 0) * i.quantidade)}</span></li>
          ))}
          {desconto > 0 && <li><span>Desconto</span><span>− {dinheiro(desconto)}</span></li>}
          <li className="resumo-total"><span>Total</span><strong>{dinheiro(total)}</strong></li>
        </ul>
        {f.ajusteOn && (
          <div className="aviso-suave">
            <b>Ajuste:</b> {f.ajuste.peca} — {[...f.ajuste.servicos, f.ajuste.descricao].filter(Boolean).join(', ')}<br />
            Pegar no alfaiate: <b>{dataCurta(f.ajuste.data_alfaiate || maxData(hoje, somarDias(f.ajuste.data_cliente, -1)))}</b> · Cliente: <b>{dataCurta(f.ajuste.data_cliente)}</b>
          </div>
        )}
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

function EscolherProduto({ aberta, fechar, produtos, escolher }: { aberta: boolean; fechar: () => void; produtos: Produto[]; escolher: (p: Produto | null, nome?: string) => void }) {
  const [busca, setBusca] = useState('')
  useEffect(() => { if (aberta) setBusca('') }, [aberta])
  const ativos = produtos.filter((p) => p.ativo && p.nome.toLowerCase().includes(busca.toLowerCase().trim()))
  const grupos = useMemo(() => {
    const g: Record<string, Produto[]> = {}
    ativos.forEach((p) => (g[p.categoria] ||= []).push(p))
    return Object.entries(g)
  }, [ativos])
  return (
    <Folha aberta={aberta} fechar={fechar} titulo="Escolher peça">
      <Busca valor={busca} onChange={setBusca} placeholder="Buscar produto…" />
      {grupos.map(([cat, lista]) => (
        <div key={cat} className="grupo-prod">
          <h3>{cat}</h3>
          {lista.map((p) => (
            <button key={p.id} className="opcao" onClick={() => escolher(p)}>
              <span>{p.nome}</span>
              {p.ajustavel && <Selo cor="info">ajuste</Selo>}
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
  const [maisCampos, setMaisCampos] = useState(!!(novo.tam_camisa || novo.tam_calca || novo.tam_paleto || novo.observacoes))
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
          <div className="grade-3">
            <Campo rotulo="Camisa"><input value={novo.tam_camisa} onChange={(e) => up({ tam_camisa: e.target.value.toUpperCase() })} maxLength={10} /></Campo>
            <Campo rotulo="Calça"><input value={novo.tam_calca} onChange={(e) => up({ tam_calca: e.target.value.toUpperCase() })} maxLength={10} /></Campo>
            <Campo rotulo="Paletó"><input value={novo.tam_paleto} onChange={(e) => up({ tam_paleto: e.target.value.toUpperCase() })} maxLength={10} /></Campo>
          </div>
          <Campo rotulo="Observações" opcional>
            <textarea value={novo.observacoes} onChange={(e) => up({ observacoes: e.target.value })} rows={2} maxLength={500} placeholder="Preferências, estilo, ocasião…" />
          </Campo>
        </>
      )}
    </div>
  )
}

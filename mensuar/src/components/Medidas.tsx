import { useEffect, useState } from 'react'
import { rpc } from '../lib/api'
import { useApp, useToast } from '../lib/store'
import type { Cliente } from '../lib/types'
import { Botao, Folha } from './ui'
import { Icone } from './Icone'
import { CamposTamanho } from '../pages/NovaVenda'

// ------------------------------------------------------------------ Cache dos clientes
// Uma única leitura de listar_clientes alimenta as medidas em vendas, ajustes e trocas.
let dono: string | null = null
let mapa: Map<string, Cliente> | null = null
let lidoEm = 0
let pendente: Promise<void> | null = null
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((f) => f())

function carregar(usuarioId: string, forcar = false): Promise<void> {
  if (dono !== usuarioId) { dono = usuarioId; mapa = null; lidoEm = 0 }
  if (!forcar && mapa && Date.now() - lidoEm < 60_000) return Promise.resolve()
  if (pendente) return pendente
  pendente = rpc<Cliente[]>('listar_clientes', { p_busca: null, p_vendedor_id: null })
    .then((l) => { mapa = new Map(l.map((c) => [c.id, c])); lidoEm = Date.now(); avisar() })
    .catch(() => { /* sem medidas não bloqueia nada */ })
    .finally(() => { pendente = null })
  return pendente
}

/** Atualiza o cliente no cache depois de editar (cadastro ou medidas). */
export function atualizarClienteCache(c: Cliente) {
  if (!mapa) return
  mapa.set(c.id, { ...(mapa.get(c.id) || {}), ...c })
  avisar()
}

function useClienteCache(id: string | null | undefined): Cliente | null {
  const { usuario } = useApp()
  const [, setV] = useState(0)
  useEffect(() => {
    const f = () => setV((x) => x + 1)
    ouvintes.add(f)
    return () => { ouvintes.delete(f) }
  }, [])
  useEffect(() => {
    if (!id || !usuario) return
    // cliente novo (ainda fora do cache): lê de novo
    carregar(usuario.id, !!mapa && !mapa.has(id) && Date.now() - lidoEm > 5_000)
  }, [id, usuario])
  return (id && mapa?.get(id)) || null
}

// ------------------------------------------------------------------ Exibição
export function temMedidas(c: Partial<Cliente> | null | undefined) {
  return !!(c && (c.tam_camisa || c.tam_calca || c.tam_paleto || c.tam_sapato))
}

function lista(c: Partial<Cliente>) {
  return ([['Camisa', c.tam_camisa], ['Calça', c.tam_calca], ['Paletó', c.tam_paleto], ['Sapato', c.tam_sapato]] as const)
    .filter(([, v]) => !!v) as [string, string][]
}

/**
 * Medidas do cliente (camisa, calça, paletó, sapato).
 * - `cliente`: usa o objeto já carregado; senão busca pelo `clienteId`.
 * - `compacto`: uma linha só (para cards de ajuste).
 * O administrador pode anotar/corrigir as medidas ali mesmo.
 */
export function MedidasCliente({ clienteId, cliente, compacto, aoSalvar }: {
  clienteId?: string | null; cliente?: Cliente | null; compacto?: boolean; aoSalvar?: (c: Cliente) => void
}) {
  const { admin } = useApp()
  const doCache = useClienteCache(cliente ? null : clienteId)
  const [local, setLocal] = useState<Cliente | null>(null)
  const [editar, setEditar] = useState(false)
  const c = local && local.id === (cliente?.id || clienteId) ? local : cliente || doCache
  if (!clienteId && !cliente) return null
  if (!c) return compacto ? null : <p className="muted mini medidas-carregando"><Icone nome="tesoura" tam={13} /> Carregando medidas…</p>

  const itens = lista(c)
  const salvo = (n: Cliente) => { setLocal(n); atualizarClienteCache(n); aoSalvar?.(n) }

  if (compacto) {
    return (
      <p className="medidas-linha mini">
        <Icone nome="tesoura" tam={13} />{' '}
        {itens.length ? itens.map(([r, v], k) => <span key={r}>{k > 0 && ' · '}{r} <b>{v}</b></span>) : <span className="muted">Sem medidas no cadastro</span>}
      </p>
    )
  }
  return (
    <div className="medidas">
      <div className="medidas-cab">
        <span><Icone nome="tesoura" tam={14} /> Medidas do cliente</span>
        {admin && <button type="button" className="link mini" onClick={() => setEditar(true)}>{itens.length ? 'Editar' : 'Anotar medidas'}</button>}
      </div>
      {itens.length ? (
        <div className="tamanhos">
          {itens.map(([r, v]) => <span key={r}><small className="muted">{r}</small><b>{v}</b></span>)}
        </div>
      ) : (
        <p className="muted mini">Nenhuma medida cadastrada ainda.</p>
      )}
      {admin && editar && <EditarMedidas c={c} fechar={() => setEditar(false)} aoSalvar={salvo} />}
    </div>
  )
}

function EditarMedidas({ c, fechar, aoSalvar }: { c: Cliente; fechar: () => void; aoSalvar: (c: Cliente) => void }) {
  const toast = useToast()
  const [f, setF] = useState({ tam_camisa: c.tam_camisa || '', tam_calca: c.tam_calca || '', tam_paleto: c.tam_paleto || '', tam_sapato: c.tam_sapato || '' })
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    setSalvando(true)
    try {
      // salvar_cliente grava o cadastro inteiro: reenvia os dados atuais e troca só as medidas
      const n = await rpc<Cliente>('salvar_cliente', { p_cliente: {
        id: c.id, nome: c.nome, whatsapp: c.whatsapp, vendedor_id: c.vendedor_id, observacoes: c.observacoes,
        nasc_dia: c.nasc_dia, nasc_mes: c.nasc_mes, nasc_ano: c.nasc_ano, ...f,
      } })
      toast('Medidas salvas')
      aoSalvar({ ...c, ...n })
      fechar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }
  return (
    <Folha aberta fechar={fechar} titulo={`Medidas · ${c.nome}`}
      rodape={<Botao variante="primario" bloco tam="g" carregando={salvando} onClick={salvar}>Salvar medidas</Botao>}>
      <p className="muted mini">Fica no cadastro do cliente e aparece na venda, nos ajustes e no alfaiate.</p>
      <CamposTamanho v={f} up={(p) => setF((x) => ({ ...x, ...p }))} />
    </Folha>
  )
}

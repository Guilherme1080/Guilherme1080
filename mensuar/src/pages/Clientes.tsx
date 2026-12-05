import { useEffect, useMemo, useState } from 'react'
import { rpc } from '../lib/api'
import { ir, useApp, useDados, useToast } from '../lib/store'
import { dataBR, diffDias, dinheiroCurto, foneBR, foneValido, mascaraFone, relativo } from '../lib/format'
import { linkWhatsApp, msgContato } from '../lib/whatsapp'
import type { Ajuste, Cliente, Venda } from '../lib/types'
import { Botao, Busca, Cabecalho, Campo, Card, Carregando, Chips, Erro, Folha, LinkWhats, Selo, Stat, Vazio, useConfirmar } from '../components/ui'
import { Icone } from '../components/Icone'
import { CardAjuste } from './Ajustes'
import { CardVenda } from './Vendas'

type Ordem = 'recentes' | 'valor' | 'sumidos' | 'nome'

export function Clientes() {
  const { admin, vendedores, hoje, usuario } = useApp()
  const [busca, setBusca] = useState('')
  const [buscaDeb, setBuscaDeb] = useState('')
  const [vend, setVend] = useState<string>('')
  const [ordem, setOrdem] = useState<Ordem>('recentes')
  const [novo, setNovo] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setBuscaDeb(busca.trim()), 300)
    return () => clearTimeout(t)
  }, [busca])
  const { dados, erro, carregando, recarregar } = useDados(
    () => rpc<Cliente[]>('listar_clientes', { p_busca: buscaDeb || null, p_vendedor_id: vend || null }),
    [buscaDeb, vend],
  )

  const lista = useMemo(() => {
    const l = [...(dados || [])]
    if (ordem === 'valor') l.sort((a, b) => (b.total_compras || 0) - (a.total_compras || 0))
    if (ordem === 'nome') l.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    if (ordem === 'sumidos') return l.filter((c) => c.ultima_compra && diffDias(hoje, c.ultima_compra) >= 60).sort((a, b) => (a.ultima_compra || '').localeCompare(b.ultima_compra || ''))
    return l
  }, [dados, ordem, hoje])

  return (
    <div className="pagina">
      <Cabecalho titulo={admin ? 'Clientes' : 'Meus clientes'} sub={dados ? `${dados.length} ${dados.length === 1 ? 'cliente' : 'clientes'}` : undefined}
        acao={admin && <Botao variante="primario" tam="p" icone="plus" onClick={() => setNovo(true)}>Novo</Botao>} />
      <Busca valor={busca} onChange={setBusca} placeholder="Buscar por nome ou WhatsApp" />
      {admin && vendedores.length > 0 && (
        <div className="rolagem-x">
          <Chips opcoes={[{ v: '', r: 'Todos' }, ...vendedores.map((v) => ({ v: v.id, r: v.nome }))]} valor={vend} onChange={setVend} />
        </div>
      )}
      <div className="rolagem-x">
        <Chips<Ordem> opcoes={[{ v: 'recentes', r: 'Compra recente' }, { v: 'valor', r: 'Maiores compras' }, { v: 'sumidos', r: 'Sem comprar há 60+ dias' }, { v: 'nome', r: 'A–Z' }]}
          valor={ordem} onChange={setOrdem} />
      </div>

      {carregando && !dados ? <Carregando /> : erro && !dados ? <Erro msg={erro} tentar={() => recarregar()} /> : lista.length === 0 ? (
        <Vazio icone="clientes" titulo={busca ? 'Nenhum cliente encontrado' : ordem === 'sumidos' ? 'Nenhum cliente sumido' : 'Nenhum cliente ainda'}
          texto={!busca && ordem !== 'sumidos' ? (admin ? 'Os clientes são cadastrados na venda (passo 4) ou pelo botão “Novo”.' : 'Seus clientes aparecem aqui quando você vende para alguém com cadastro.') : undefined} />
      ) : (
        <div className="lista-cards">
          {ordem === 'sumidos' && <p className="aviso-suave mini">Clientes que não compram há mais de 60 dias — bom momento para mandar uma mensagem.</p>}
          {lista.map((c) => (
            <article key={c.id} className="card cli card-click" onClick={() => ir(`clientes/${c.id}`)}>
              <span className="avatar">{c.nome[0]}</span>
              <div className="cli-corpo">
                <strong className="trunca">{c.nome}</strong>
                <span className="muted mini trunca">{foneBR(c.whatsapp)}{admin && c.vendedor_nome ? ` · ${c.vendedor_nome}` : ''}</span>
                <span className="mini">
                  {c.qtd_compras ? <>{c.qtd_compras} {c.qtd_compras === 1 ? 'compra' : 'compras'} · {dinheiroCurto(c.total_compras)} · última {relativo(c.ultima_compra!, hoje)}</> : <span className="muted">Sem compras</span>}
                </span>
                {!!c.ajustes_abertos && <Selo cor="info">{c.ajustes_abertos} ajuste(s) em andamento</Selo>}
              </div>
              <div className="cli-acoes" onClick={(e) => e.stopPropagation()}>
                <LinkWhats href={linkWhatsApp(c.whatsapp, msgContato(c.nome, admin ? 'a equipe' : usuario?.nome || ''))} tam="p" />
              </div>
            </article>
          ))}
        </div>
      )}
      {admin && <FormCliente aberta={novo} fechar={() => setNovo(false)} aoSalvar={(c) => ir(`clientes/${c.id}`)} />}
    </div>
  )
}

export function ClienteDetalhe({ id }: { id: string }) {
  const { admin, usuario, hoje } = useApp()
  const toast = useToast()
  const confirmar = useConfirmar()
  const [editar, setEditar] = useState(false)
  const { dados, erro, carregando, recarregar } = useDados(
    () => rpc<{ cliente: Cliente & { vendedor_nome: string | null }; vendas: Venda[]; ajustes: Ajuste[] }>('cliente_detalhe', { p_id: id }),
    [id],
  )
  if (carregando && !dados) return <div className="pagina"><Carregando /></div>
  if (erro && !dados) return <div className="pagina"><Cabecalho titulo="Cliente" voltar={() => history.back()} /><Erro msg={erro} tentar={() => recarregar()} /></div>
  if (!dados) return null
  const { cliente: c, vendas, ajustes } = dados
  const validas = vendas.filter((v) => !v.cancelada)
  const total = validas.reduce((s, v) => s + v.total, 0)
  const ultima = validas[0]?.data

  async function excluir() {
    const ok = await confirmar({ titulo: 'Excluir cliente?', texto: <>O cadastro de <b>{c.nome}</b> será apagado. As vendas continuam registradas, só sem o vínculo.</>, ok: 'Excluir', perigo: true })
    if (!ok) return
    try {
      await rpc('excluir_cliente', { p_id: c.id })
      toast('Cliente excluído')
      ir('clientes')
    } catch (e) {
      toast((e as Error).message, 'erro')
    }
  }

  return (
    <div className="pagina pagina-estreita">
      <Cabecalho titulo={c.nome} sub={c.vendedor_nome ? `Cliente de ${c.vendedor_nome}` : 'Sem vendedor definido'} voltar={() => (history.length > 1 ? history.back() : ir('clientes'))}
        acao={admin && <Botao tam="p" icone="editar" onClick={() => setEditar(true)}>Editar</Botao>} />

      <Card>
        <div className="contato">
          <div>
            <span className="muted mini">WhatsApp</span>
            <strong>{foneBR(c.whatsapp) || '—'}</strong>
          </div>
          <div className="contato-btns">
            {c.whatsapp && <a className="btn btn-secundario btn-m" href={`tel:+${c.whatsapp}`} aria-label="Ligar"><Icone nome="telefone" tam={18} /></a>}
            <LinkWhats href={linkWhatsApp(c.whatsapp, msgContato(c.nome, admin ? 'a equipe' : usuario?.nome || ''))}>WhatsApp</LinkWhats>
          </div>
        </div>
        {(c.tam_camisa || c.tam_calca || c.tam_paleto) && (
          <div className="tamanhos">
            {c.tam_camisa && <span><small className="muted">Camisa</small><b>{c.tam_camisa}</b></span>}
            {c.tam_calca && <span><small className="muted">Calça</small><b>{c.tam_calca}</b></span>}
            {c.tam_paleto && <span><small className="muted">Paletó</small><b>{c.tam_paleto}</b></span>}
          </div>
        )}
        {c.observacoes && <p className="obs">{c.observacoes}</p>}
        <p className="muted mini">Cliente desde {dataBR(c.criado_em)}</p>
      </Card>

      <div className="grade-3">
        <Stat rotulo="Compras" valor={validas.length} />
        <Stat rotulo="Total" valor={dinheiroCurto(total)} />
        <Stat rotulo="Última" valor={ultima ? dataBR(ultima, false) : '—'} sub={ultima ? relativo(ultima, hoje) : undefined} />
      </div>

      {ajustes.length > 0 && (
        <>
          <h2 className="secao-tit">Ajustes</h2>
          <div className="lista-cards">
            {ajustes.map((a) => <CardAjuste key={a.id} a={a} onMudou={() => recarregar(true)} />)}
          </div>
        </>
      )}

      <h2 className="secao-tit">Histórico de compras {!admin && <small className="muted">(com você)</small>}</h2>
      {vendas.length === 0 ? <p className="muted">Nenhuma compra registrada.</p> : (
        <div className="lista-cards">
          {vendas.map((v) => <CardVenda key={v.id} v={v} aoMudar={() => recarregar(true)} />)}
        </div>
      )}

      {admin && (
        <div className="zona-perigo">
          <Botao variante="fantasma" icone="lixo" className="perigo-txt" onClick={excluir}>Excluir cliente</Botao>
        </div>
      )}
      {admin && <FormCliente aberta={editar} fechar={() => setEditar(false)} cliente={c} aoSalvar={() => recarregar(true)} />}
    </div>
  )
}

export function FormCliente({ aberta, fechar, cliente, aoSalvar }: { aberta: boolean; fechar: () => void; cliente?: Cliente; aoSalvar: (c: Cliente) => void }) {
  const { vendedores } = useApp()
  const toast = useToast()
  const vazio = { nome: '', whatsapp: '', vendedor_id: '', tam_camisa: '', tam_calca: '', tam_paleto: '', observacoes: '' }
  const [f, setF] = useState(vazio)
  const [salvando, setSalvando] = useState(false)
  useEffect(() => {
    if (!aberta) return
    setF(cliente ? {
      nome: cliente.nome, whatsapp: mascaraFone(cliente.whatsapp || ''), vendedor_id: cliente.vendedor_id || '',
      tam_camisa: cliente.tam_camisa || '', tam_calca: cliente.tam_calca || '', tam_paleto: cliente.tam_paleto || '', observacoes: cliente.observacoes || '',
    } : vazio)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta, cliente])
  const up = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))

  async function salvar() {
    if (!f.nome.trim()) return toast('Informe o nome', 'erro')
    if (!foneValido(f.whatsapp)) return toast('Informe o WhatsApp com DDD', 'erro')
    setSalvando(true)
    try {
      const c = await rpc<Cliente>('salvar_cliente', { p_cliente: { ...f, id: cliente?.id || null } })
      toast(cliente ? 'Cliente atualizado' : 'Cliente cadastrado')
      fechar()
      aoSalvar(c)
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Folha aberta={aberta} fechar={fechar} titulo={cliente ? 'Editar cliente' : 'Novo cliente'}
      rodape={<Botao variante="primario" bloco tam="g" carregando={salvando} onClick={salvar}>Salvar</Botao>}>
      <div className="form">
        <Campo rotulo="Nome completo"><input value={f.nome} onChange={(e) => up({ nome: e.target.value })} autoCapitalize="words" maxLength={80} /></Campo>
        <Campo rotulo="WhatsApp"><input type="tel" inputMode="tel" value={f.whatsapp} onChange={(e) => up({ whatsapp: mascaraFone(e.target.value) })} placeholder="(11) 98765-4321" /></Campo>
        <Campo rotulo="Vendedor responsável">
          <select value={f.vendedor_id} onChange={(e) => up({ vendedor_id: e.target.value })}>
            <option value="">— Nenhum —</option>
            {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}{!v.ativo ? ' (inativo)' : ''}</option>)}
          </select>
        </Campo>
        <div className="grade-3">
          <Campo rotulo="Camisa"><input value={f.tam_camisa} onChange={(e) => up({ tam_camisa: e.target.value.toUpperCase() })} maxLength={10} /></Campo>
          <Campo rotulo="Calça"><input value={f.tam_calca} onChange={(e) => up({ tam_calca: e.target.value.toUpperCase() })} maxLength={10} /></Campo>
          <Campo rotulo="Paletó"><input value={f.tam_paleto} onChange={(e) => up({ tam_paleto: e.target.value.toUpperCase() })} maxLength={10} /></Campo>
        </div>
        <Campo rotulo="Observações" opcional><textarea value={f.observacoes} onChange={(e) => up({ observacoes: e.target.value })} rows={3} maxLength={500} /></Campo>
      </div>
    </Folha>
  )
}

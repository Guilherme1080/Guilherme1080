import { useEffect, useMemo, useState } from 'react'
import { rpc } from '../lib/api'
import { ir, useApp, useDados, useToast } from '../lib/store'
import { dataBR, diffDias, dinheiro, dinheiroCurto, foneBR, foneValido, lerNascimento, mascaraFone, mascaraNascimento, proximoAniversario, quandoAniversario, relativo, textoNascimento } from '../lib/format'
import { msgCashbackLembrete } from '../lib/mensagens'
import { linkWhatsApp, msgContato } from '../lib/whatsapp'
import type { Ajuste, CashbackCliente, Cliente, Cupom, Troca, Venda } from '../lib/types'
import { Botao, Busca, Cabecalho, Campo, Card, Carregando, Chips, Erro, Folha, LinkWhats, Selo, Stat, Vazio, useConfirmar } from '../components/ui'
import { Icone } from '../components/Icone'
import { atualizarClienteCache } from '../components/Medidas'
import { CardAjuste } from './Ajustes'
import { CardVenda } from './Vendas'
import { CardCupom } from './Cashback'
import { EnviarMensagem } from '../components/Mensagem'
import { CardTroca } from './Trocas'
import { CamposTamanho } from './NovaVenda'

type Ordem = 'recentes' | 'valor' | 'sumidos' | 'cashback' | 'aniversario' | 'nome'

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
    if (ordem === 'cashback') return l.filter((c) => (c.cashback || 0) > 0).sort((a, b) => (b.cashback || 0) - (a.cashback || 0))
    if (ordem === 'aniversario') {
      return l.filter((c) => c.nasc_dia)
        .map((c) => ({ c, d: proximoAniversario(c.nasc_dia, c.nasc_mes, hoje)!.dias }))
        .sort((a, b) => a.d - b.d).map((x) => x.c)
    }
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
        <Chips<Ordem> opcoes={[{ v: 'recentes', r: 'Compra recente' }, { v: 'valor', r: 'Maiores compras' }, { v: 'sumidos', r: 'Sem comprar há 60+ dias' }, { v: 'cashback', r: 'Com cashback' }, { v: 'aniversario', r: 'Próximos aniversários' }, { v: 'nome', r: 'A–Z' }]}
          valor={ordem} onChange={setOrdem} />
      </div>

      {carregando && !dados ? <Carregando /> : erro && !dados ? <Erro msg={erro} tentar={() => recarregar()} /> : lista.length === 0 ? (
        <Vazio icone="clientes" titulo={busca ? 'Nenhum cliente encontrado' : ordem === 'sumidos' ? 'Nenhum cliente sumido' : ordem === 'cashback' ? 'Nenhum cliente com cashback disponível' : ordem === 'aniversario' ? 'Nenhum cliente com aniversário cadastrado' : 'Nenhum cliente ainda'}
          texto={!busca && !['sumidos', 'cashback', 'aniversario'].includes(ordem) ? (admin ? 'Os clientes são cadastrados na venda (passo 4) ou pelo botão “Novo”.' : 'Seus clientes aparecem aqui quando você vende para alguém com cadastro.') : undefined} />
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
                <SelosCliente c={c} hoje={hoje} />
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
    () => rpc<{ cliente: Cliente & { vendedor_nome: string | null }; vendas: Venda[]; ajustes: Ajuste[]; trocas: Troca[]; cashback: CashbackCliente & { recebido: number; usado: number; cupons: Cupom[] } }>('cliente_detalhe', { p_id: id }),
    [id],
  )
  if (carregando && !dados) return <div className="pagina"><Carregando /></div>
  if (erro && !dados) return <div className="pagina"><Cabecalho titulo="Cliente" voltar={() => history.back()} /><Erro msg={erro} tentar={() => recarregar()} /></div>
  if (!dados) return null
  const { cliente: c, vendas, ajustes, cashback } = dados
  const trocas = dados.trocas || []
  const aniv = proximoAniversario(c.nasc_dia, c.nasc_mes, hoje)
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
        {(c.tam_camisa || c.tam_calca || c.tam_paleto || c.tam_sapato) && (
          <div className="tamanhos">
            {c.tam_camisa && <span><small className="muted">Camisa</small><b>{c.tam_camisa}</b></span>}
            {c.tam_calca && <span><small className="muted">Calça</small><b>{c.tam_calca}</b></span>}
            {c.tam_paleto && <span><small className="muted">Paletó</small><b>{c.tam_paleto}</b></span>}
            {c.tam_sapato && <span><small className="muted">Sapato</small><b>{c.tam_sapato}</b></span>}
          </div>
        )}
        {c.observacoes && <p className="obs">{c.observacoes}</p>}
        {aniv ? (
          <p className="mini"><Icone nome="bolo" tam={14} /> Aniversário {textoNascimento(c.nasc_dia, c.nasc_mes, c.nasc_ano)}
            <span className="muted"> · {aniv.dias === 0 ? 'é hoje! 🎉' : quandoAniversario(aniv.dias)}{c.nasc_ano ? ` · faz ${+aniv.data.slice(0, 4) - c.nasc_ano} anos` : ''}</span></p>
        ) : (
          <p className="muted mini"><Icone nome="bolo" tam={14} /> Sem data de aniversário{admin && <> · <button type="button" className="link mini" onClick={() => setEditar(true)}>cadastrar</button></>}</p>
        )}
        <p className="muted mini">Cliente desde {dataBR(c.criado_em)}</p>
      </Card>

      <div className="grade-3">
        <Stat rotulo="Compras" valor={validas.length} />
        <Stat rotulo="Total" valor={dinheiroCurto(total)} />
        <Stat rotulo="Última" valor={ultima ? dataBR(ultima, false) : '—'} sub={ultima ? relativo(ultima, hoje) : undefined} />
      </div>

      <BlocoCashback cliente={c} cb={cashback} vendedor={c.vendedor_nome || (admin ? null : usuario?.nome || null)} onMudou={() => recarregar(true)} />

      {ajustes.length > 0 && (
        <>
          <h2 className="secao-tit">Ajustes</h2>
          <div className="lista-cards">
            {ajustes.map((a) => <CardAjuste key={a.id} a={a} onMudou={() => recarregar(true)} />)}
          </div>
        </>
      )}

      {(trocas.length > 0 || admin) && (
        <>
          <div className="secao-cab">
            <h2 className="secao-tit">Trocas</h2>
            {admin && <Botao tam="p" icone="atualizar" onClick={() => ir(`nova-troca/${c.id}`)}>Registrar troca</Botao>}
          </div>
          {trocas.length === 0 ? <p className="muted mini">Nenhuma troca registrada.</p> : (
            <div className="lista-cards">
              {trocas.map((t) => <CardTroca key={t.id} t={t} semCliente aoMudar={() => recarregar(true)} />)}
            </div>
          )}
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
  const vazio = { nome: '', whatsapp: '', nasc: '', vendedor_id: '', tam_camisa: '', tam_calca: '', tam_paleto: '', tam_sapato: '', observacoes: '' }
  const [f, setF] = useState(vazio)
  const [salvando, setSalvando] = useState(false)
  useEffect(() => {
    if (!aberta) return
    setF(cliente ? {
      nome: cliente.nome, whatsapp: mascaraFone(cliente.whatsapp || ''), vendedor_id: cliente.vendedor_id || '',
      nasc: textoNascimento(cliente.nasc_dia, cliente.nasc_mes, cliente.nasc_ano),
      tam_camisa: cliente.tam_camisa || '', tam_calca: cliente.tam_calca || '', tam_paleto: cliente.tam_paleto || '', tam_sapato: cliente.tam_sapato || '', observacoes: cliente.observacoes || '',
    } : vazio)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta, cliente])
  const up = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))

  async function salvar() {
    if (!f.nome.trim()) return toast('Informe o nome', 'erro')
    if (!foneValido(f.whatsapp)) return toast('Informe o WhatsApp com DDD', 'erro')
    const nasc = lerNascimento(f.nasc)
    if (nasc === 'erro') return toast('Aniversário inválido. Use dia/mês, ex.: 15/03 ou 15/03/1990', 'erro')
    setSalvando(true)
    try {
      const { nasc: _n, ...resto } = f
      const c = await rpc<Cliente>('salvar_cliente', { p_cliente: { ...resto, id: cliente?.id || null, nasc_dia: nasc?.nasc_dia ?? null, nasc_mes: nasc?.nasc_mes ?? null, nasc_ano: nasc?.nasc_ano ?? null } })
      toast(cliente ? 'Cliente atualizado' : 'Cliente cadastrado')
      atualizarClienteCache(c)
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
        <Campo rotulo="Aniversário" opcional erro={f.nasc && lerNascimento(f.nasc) === 'erro' ? 'Data inválida' : null} dica="Ex.: 15/03 ou 15/03/1990 (o ano é opcional)">
          <input inputMode="numeric" value={f.nasc} onChange={(e) => up({ nasc: mascaraNascimento(e.target.value) })} placeholder="DD/MM" maxLength={10} />
        </Campo>
        <Campo rotulo="Vendedor responsável">
          <select value={f.vendedor_id} onChange={(e) => up({ vendedor_id: e.target.value })}>
            <option value="">— Nenhum —</option>
            {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}{!v.ativo ? ' (inativo)' : ''}</option>)}
          </select>
        </Campo>
        <CamposTamanho v={f} up={up} />
        <Campo rotulo="Observações" opcional><textarea value={f.observacoes} onChange={(e) => up({ observacoes: e.target.value })} rows={3} maxLength={500} /></Campo>
      </div>
    </Folha>
  )
}

function SelosCliente({ c, hoje }: { c: Cliente; hoje: string }) {
  const aniv = proximoAniversario(c.nasc_dia, c.nasc_mes, hoje)
  const selos = [
    !!c.ajustes_abertos && <Selo key="aj" cor="info">{c.ajustes_abertos} ajuste(s) em andamento</Selo>,
    (c.cashback || 0) > 0 && <Selo key="cb" cor="ok">{dinheiro(c.cashback)} de cashback</Selo>,
    aniv && aniv.dias <= 7 && <Selo key="an" cor="alerta">🎂 {aniv.dias === 0 ? 'Aniversário hoje' : `Aniversário ${quandoAniversario(aniv.dias)}`}</Selo>,
  ].filter(Boolean)
  return selos.length ? <div className="selos">{selos}</div> : null
}

function BlocoCashback({ cliente: c, cb, vendedor, onMudou }: {
  cliente: Cliente; cb: CashbackCliente & { recebido: number; usado: number; cupons: Cupom[] }; vendedor: string | null; onMudou: () => void
}) {
  const { hoje, config } = useApp()
  const [todos, setTodos] = useState(false)
  const ativos = cb.cupons.filter((x) => x.situacao === 'ativo')
  const outros = cb.cupons.filter((x) => x.situacao !== 'ativo')
  if (!cb.cupons.length) return null
  return (
    <>
      <h2 className="secao-tit">Cashback</h2>
      <div className="grade-3">
        <Stat destaque rotulo="Disponível" valor={dinheiro(cb.valor)} sub={cb.qtd ? `${cb.qtd} ${cb.qtd === 1 ? 'cupom' : 'cupons'}` : 'nenhum cupom'} />
        <Stat rotulo="Já ganhou" valor={dinheiro(cb.recebido)} />
        <Stat rotulo="Já usou" valor={dinheiro(cb.usado)} />
      </div>
      {cb.valor > 0 && c.whatsapp && (
        <Card>
          <p className="mini">Lembrar o cliente do saldo de cashback:</p>
          <EnviarMensagem fone={c.whatsapp} titulo="Lembrete de cashback"
            texto={msgCashbackLembrete(config, { cliente: c.nome, vendedor, codigos: cb.codigos, valor: cb.valor, expira: cb.expira_em })}
            rotulo="Avisar do cashback" />
        </Card>
      )}
      {ativos.length > 0 && (
        <div className="lista-cards">
          {ativos.map((x) => <CardCupom key={x.id} c={{ ...x, cliente_nome: c.nome, cliente_whatsapp: c.whatsapp, vendedor_nome: vendedor }} hoje={hoje} onMudou={onMudou} semCliente />)}
        </div>
      )}
      {outros.length > 0 && (
        todos ? (
          <div className="lista-cards">
            {outros.map((x) => <CardCupom key={x.id} c={x} hoje={hoje} onMudou={onMudou} semCliente />)}
          </div>
        ) : (
          <button type="button" className="link mini" onClick={() => setTodos(true)}>Ver {outros.length} {outros.length === 1 ? 'cupom usado/vencido' : 'cupons usados/vencidos'}</button>
        )
      )}
    </>
  )
}

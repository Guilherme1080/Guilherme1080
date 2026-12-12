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

export function Ajustes() {
  const { admin, hoje, recarregarAjustes } = useApp()
  const [filtro, setFiltro] = useState<Filtro>('abertos')
  const [novo, setNovo] = useState(false)
  const [editar, setEditar] = useState<Ajuste | null>(null)
  const { dados, erro, carregando, recarregar } = useDados(() => rpc<Ajuste[]>('listar_ajustes', { p_filtro: filtro }), [filtro], { intervalo: 90000 })

  const atualizar = async () => {
    await recarregar(true)
    recarregarAjustes()
  }

  const lista = dados || []
  const grupos: { titulo: string; dica?: string; cor: string; itens: Ajuste[] }[] =
    filtro === 'abertos'
      ? [
          { titulo: 'Atrasados', dica: 'Passou do dia combinado com o cliente', cor: 'perigo', itens: lista.filter((a) => a.status !== 'pronto' && diffDias(a.data_cliente, hoje) < 0) },
          { titulo: 'Pegar no alfaiate hoje', cor: 'alerta', itens: lista.filter((a) => a.status === 'alfaiate' && diffDias(a.data_alfaiate, hoje) <= 0 && diffDias(a.data_cliente, hoje) >= 0) },
          { titulo: 'Prontos — avisar o cliente', cor: 'ok', itens: lista.filter((a) => a.status === 'pronto' && !a.avisado_em) },
          { titulo: 'Prontos — aguardando o cliente retirar', cor: 'ok', itens: lista.filter((a) => a.status === 'pronto' && a.avisado_em) },
          { titulo: 'Aguardando envio ao alfaiate', cor: 'neutro', itens: lista.filter((a) => a.status === 'aguardando' && diffDias(a.data_cliente, hoje) >= 0) },
          { titulo: 'No alfaiate', cor: 'info', itens: lista.filter((a) => a.status === 'alfaiate' && diffDias(a.data_alfaiate, hoje) > 0 && diffDias(a.data_cliente, hoje) >= 0) },
        ].map((g) => ({ ...g, itens: [...g.itens].sort((x, y) => x.data_cliente.localeCompare(y.data_cliente)) }))
      : [{ titulo: '', cor: 'neutro', itens: lista }]

  return (
    <div className="pagina">
      <Cabecalho titulo="Ajustes" sub="Alfaiataria: prazos e avisos aos clientes"
        acao={admin && <Botao variante="primario" tam="p" icone="plus" onClick={() => setNovo(true)}>Novo</Botao>} />
      <Segmentos opcoes={[{ v: 'abertos', r: 'Em aberto' }, { v: 'entregue', r: 'Entregues' }, { v: 'cancelado', r: 'Cancelados' }]} valor={filtro} onChange={setFiltro} />

      {carregando && !dados ? <Carregando /> : erro && !dados ? <Erro msg={erro} tentar={() => recarregar()} /> : lista.length === 0 ? (
        <Vazio icone="tesoura" titulo={filtro === 'abertos' ? 'Nenhum ajuste em andamento' : 'Nada por aqui'}
          texto={filtro === 'abertos' ? 'Os ajustes são criados junto com a venda (passo 5) ou pelo botão “Novo”.' : undefined} />
      ) : (
        grupos.filter((g) => g.itens.length).map((g) => (
          <div key={g.titulo || 'lista'} className="grupo-aj">
            {g.titulo && (
              <h2 className={`grupo-tit grupo-${g.cor}`}>
                {g.titulo} <span>{g.itens.length}</span>
              </h2>
            )}
            {g.dica && <p className="muted mini">{g.dica}</p>}
            <div className="lista-cards">
              {g.itens.map((a) => <CardAjuste key={a.id} a={a} onMudou={atualizar} onEditar={() => setEditar(a)} />)}
            </div>
          </div>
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
      {a.status === 'pronto' && a.avisado_em && <p className="muted mini"><Icone nome="check" tam={13} /> Cliente avisado em {dataHoraBR(a.avisado_em)}</p>}

      {!compacto && aberto && (
        <div className="aj-acoes">
          {admin && a.status === 'aguardando' && <Botao variante="primario" carregando={ocupado} icone="seta" onClick={() => mudar('alfaiate', 'Marcado como enviado ao alfaiate')}>Enviei ao alfaiate</Botao>}
          {admin && a.status === 'alfaiate' && <Botao variante="primario" carregando={ocupado} icone="check" onClick={() => mudar('pronto', 'Peça pronta! Agora avise o cliente.')}>Peguei, está pronto</Botao>}
          {a.status === 'pronto' && wa && (
            <LinkWhats href={wa} onClick={avisado}>{a.avisado_em ? 'Avisar de novo' : 'Avisar cliente'}</LinkWhats>
          )}
          {admin && a.status === 'pronto' && <Botao variante="primario" carregando={ocupado} icone="check" onClick={() => mudar('entregue', 'Ajuste entregue ao cliente')}>Cliente retirou</Botao>}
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

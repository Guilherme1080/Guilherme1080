import { useEffect, useState } from 'react'
import { rpc } from '../lib/api'
import { ir, useApp, useDados, useToast } from '../lib/store'
import { dinheiro, lerDinheiro, mesNome } from '../lib/format'
import type { Produto, Usuario } from '../lib/types'
import { Alternar, Botao, Cabecalho, Campo, Card, Carregando, Erro, Folha, NavMes, Selo, Vazio } from '../components/ui'
import { Icone } from '../components/Icone'
import { ajustesUrgentes } from '../components/Layout'
import { FormSenha } from './Login'

// =====================================================================  MAIS
export function Mais() {
  const { usuario, admin, sair, contadores, ajustesAbertos, hoje } = useApp()
  const urgentes = ajustesUrgentes(ajustesAbertos, hoje)
  const itens: { rota: string; icone: string; titulo: string; sub?: string; badge?: number }[] = admin
    ? [
        { rota: 'vendas', icone: 'recibo', titulo: 'Vendas', sub: 'Histórico, filtros e planilha' },
        { rota: 'clientes', icone: 'clientes', titulo: 'Clientes', sub: 'Cadastro e contato' },
        { rota: 'trocas', icone: 'atualizar', titulo: 'Trocas', sub: 'O que entrou, o que saiu e a diferença' },
        { rota: 'aniversarios', icone: 'bolo', titulo: 'Aniversários', sub: 'Parabéns no dia certo', badge: contadores.aniversarios },
        { rota: 'cashback', icone: 'cupom', titulo: 'Cashback', sub: 'Cupons dos clientes' },
        { rota: 'delta', icone: 'dinheiro', titulo: 'Guelta', sub: contadores.delta_pedidos ? 'Pedidos para aprovar' : 'Comissão dos vendedores', badge: contadores.delta_pedidos },
        { rota: 'metas', icone: 'alvo', titulo: 'Metas', sub: 'Meta mensal de cada vendedor' },
        { rota: 'equipe', icone: 'equipe', titulo: 'Equipe', sub: 'Logins e senhas' },
        { rota: 'produtos', icone: 'caixa', titulo: 'Produtos', sub: 'Catálogo de peças' },
        { rota: 'config', icone: 'config', titulo: 'Configurações', sub: 'Cashback, lembretes, guelta e mensagens' },
        { rota: 'conta', icone: 'usuario', titulo: 'Minha conta', sub: usuario?.nome },
      ]
    : [
        { rota: 'vendas', icone: 'recibo', titulo: 'Minhas vendas', sub: 'Histórico do mês' },
        { rota: 'ajustes', icone: 'tesoura', titulo: 'Ajustes', sub: 'Alfaiataria dos seus clientes', badge: urgentes },
        { rota: 'trocas', icone: 'atualizar', titulo: 'Trocas', sub: 'Trocas dos seus clientes' },
        { rota: 'conta', icone: 'usuario', titulo: 'Minha conta', sub: usuario?.nome },
      ]
  return (
    <div className="pagina pagina-estreita">
      <Cabecalho titulo="Mais" />
      <div className="tiles">
        {itens.map((i) => (
          <a key={i.rota} className="tile" href={`#/${i.rota}`}>
            <span className="tile-ic">
              <Icone nome={i.icone} tam={24} />
              {!!i.badge && <b className="badge">{i.badge}</b>}
            </span>
            <strong>{i.titulo}</strong>
            <small className="muted">{i.sub}</small>
          </a>
        ))}
      </div>
      <Botao variante="fantasma" icone="sair" bloco onClick={sair}>Sair</Botao>
    </div>
  )
}

// =====================================================================  METAS
export function Metas() {
  const { vendedores, hoje } = useApp()
  const toast = useToast()
  const [am, setAm] = useState({ ano: +hoje.slice(0, 4), mes: +hoje.slice(5, 7) })
  const [valores, setValores] = useState<Record<string, string>>({})
  const [salvando, setSalvando] = useState(false)
  const [copiando, setCopiando] = useState(false)
  const { dados, erro, carregando, recarregar } = useDados(() => rpc<{ vendedor_id: string | null; valor: number }[]>('listar_metas', { p_ano: am.ano, p_mes: am.mes }), [am.ano, am.mes])

  const paraTexto = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  useEffect(() => {
    if (!dados) return
    const v: Record<string, string> = {}
    dados.forEach((m) => (v[m.vendedor_id || 'loja'] = paraTexto(m.valor)))
    setValores(v)
  }, [dados])

  const ativos = vendedores.filter((v) => v.ativo || valores[v.id])
  const diasMes = new Date(Date.UTC(am.ano, am.mes, 0)).getUTCDate()
  const soma = ativos.reduce((s, v) => s + (lerDinheiro(valores[v.id]) || 0), 0)
  const invalidos = Object.entries(valores).filter(([, t]) => t.trim() && lerDinheiro(t) === null)

  async function copiarAnterior() {
    setCopiando(true)
    try {
      const a = am.mes === 1 ? { ano: am.ano - 1, mes: 12 } : { ano: am.ano, mes: am.mes - 1 }
      const ant = await rpc<{ vendedor_id: string | null; valor: number }[]>('listar_metas', { p_ano: a.ano, p_mes: a.mes })
      if (!ant.length) return toast(`Nenhuma meta em ${mesNome(a.ano, a.mes)}`, 'info')
      const v: Record<string, string> = {}
      ant.forEach((m) => (v[m.vendedor_id || 'loja'] = paraTexto(m.valor)))
      setValores(v)
      toast('Metas copiadas. Confira e salve.', 'info')
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setCopiando(false)
    }
  }

  async function salvar() {
    if (invalidos.length) return toast('Há um valor inválido', 'erro')
    setSalvando(true)
    try {
      const metas = [
        { vendedor_id: null, valor: lerDinheiro(valores.loja || '') || 0 },
        ...vendedores.map((v) => ({ vendedor_id: v.id, valor: lerDinheiro(valores[v.id] || '') || 0 })),
      ]
      await rpc('salvar_metas', { p_ano: am.ano, p_mes: am.mes, p_metas: metas })
      toast(`Metas de ${mesNome(am.ano, am.mes)} salvas`)
      recarregar(true)
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="pagina pagina-estreita com-rodape-fixo">
      <Cabecalho titulo="Metas" sub="Defina quanto cada vendedor precisa vender no mês" voltar={() => ir('mais')} />
      <NavMes ano={am.ano} mes={am.mes} onChange={(ano, mes) => setAm({ ano, mes })} />
      {carregando && !dados ? <Carregando /> : erro && !dados ? <Erro msg={erro} tentar={() => recarregar()} /> : (
        <>
          <Card titulo="Por vendedor" acao={<Botao tam="p" variante="fantasma" carregando={copiando} onClick={copiarAnterior}>Copiar mês anterior</Botao>}>
            {ativos.length === 0 ? <p className="muted">Nenhum vendedor ativo.</p> : (
              <div className="form">
                {ativos.map((v) => {
                  const n = lerDinheiro(valores[v.id] || '') || 0
                  return (
                    <Campo key={v.id} rotulo={v.nome} erro={valores[v.id]?.trim() && lerDinheiro(valores[v.id]) === null ? 'Valor inválido' : null}
                      dica={n > 0 ? `≈ ${dinheiro(n / diasMes)} por dia (${diasMes} dias)` : 'Sem meta'}>
                      <div className="input-prefixo">
                        <span>R$</span>
                        <input inputMode="decimal" value={valores[v.id] || ''} placeholder="0,00"
                          onChange={(e) => setValores((x) => ({ ...x, [v.id]: e.target.value.replace(/[^\d.,]/g, '') }))} />
                      </div>
                    </Campo>
                  )
                })}
              </div>
            )}
          </Card>
          <Card titulo="Meta da loja">
            <Campo rotulo="Meta total da loja" opcional dica={`Se ficar em branco, a meta da loja é a soma dos vendedores: ${dinheiro(soma)}`}>
              <div className="input-prefixo">
                <span>R$</span>
                <input inputMode="decimal" value={valores.loja || ''} placeholder={soma ? paraTexto(soma) : '0,00'}
                  onChange={(e) => setValores((x) => ({ ...x, loja: e.target.value.replace(/[^\d.,]/g, '') }))} />
              </div>
            </Campo>
          </Card>
          <p className="muted mini">A meta do dia é calculada automaticamente: o que falta para a meta ÷ dias que faltam no mês (contando hoje).</p>
        </>
      )}
      <div className="rodape-fixo">
        <div className="rodape-total"><span className="muted">Soma vendedores</span><strong>{dinheiro(soma)}</strong></div>
        <Botao variante="primario" tam="g" carregando={salvando} onClick={salvar} disabled={!dados}>Salvar metas</Botao>
      </div>
    </div>
  )
}

// =====================================================================  EQUIPE
export function Equipe() {
  const { usuario, recarregarBase } = useApp()
  const [editar, setEditar] = useState<Usuario | 'novo' | null>(null)
  const { dados, erro, carregando, recarregar } = useDados(() => rpc<Usuario[]>('listar_usuarios'), [])
  return (
    <div className="pagina pagina-estreita">
      <Cabecalho titulo="Equipe" sub="Quem acessa o sistema" voltar={() => ir('mais')}
        acao={<Botao variante="primario" tam="p" icone="plus" onClick={() => setEditar('novo')}>Novo</Botao>} />
      {carregando && !dados ? <Carregando /> : erro && !dados ? <Erro msg={erro} tentar={() => recarregar()} /> : (
        <div className="lista-cards">
          {(dados || []).map((u) => (
            <article key={u.id} className="card cli card-click" onClick={() => setEditar(u)}>
              <span className="avatar">{u.nome[0]}</span>
              <div className="cli-corpo">
                <strong>{u.nome} {u.id === usuario?.id && <small className="muted">(você)</small>}</strong>
                <span className="muted mini">usuário: {u.usuario}</span>
                <span className="selos">
                  <Selo cor={u.papel === 'admin' ? 'ok' : 'neutro'}>{u.papel === 'admin' ? 'Administrador' : 'Vendedor'}</Selo>
                  {u.vende && u.papel === 'admin' && <Selo>também vende</Selo>}
                  {!u.ativo && <Selo cor="perigo">inativo</Selo>}
                  {u.trocar_senha && u.ativo && <Selo cor="alerta">senha provisória</Selo>}
                </span>
              </div>
              <Icone nome="direita" />
            </article>
          ))}
        </div>
      )}
      <p className="muted mini">Vendedores só veem o próprio painel, suas metas, seus clientes e suas vendas. Apenas o administrador registra vendas, cadastra metas e gerencia a equipe.</p>
      {editar && <FormUsuario u={editar === 'novo' ? null : editar} fechar={() => setEditar(null)} aoSalvar={() => { recarregar(true); recarregarBase() }} />}
    </div>
  )
}

function FormUsuario({ u, fechar, aoSalvar }: { u: Usuario | null; fechar: () => void; aoSalvar: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ nome: u?.nome || '', usuario: u?.usuario || '', papel: u?.papel || 'vendedor', vende: u?.vende ?? true, ativo: u?.ativo ?? true, senha: '' })
  const [salvando, setSalvando] = useState(false)
  const up = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  async function salvar() {
    setSalvando(true)
    try {
      await rpc('salvar_usuario', { p_dados: { ...f, id: u?.id || null, senha: f.senha || null } })
      toast(u ? 'Dados atualizados' : 'Pessoa adicionada à equipe')
      fechar()
      aoSalvar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }
  return (
    <Folha aberta fechar={fechar} titulo={u ? `Editar ${u.nome}` : 'Nova pessoa na equipe'}
      rodape={<Botao variante="primario" bloco tam="g" carregando={salvando} onClick={salvar}>Salvar</Botao>}>
      <div className="form">
        <Campo rotulo="Nome"><input value={f.nome} onChange={(e) => up({ nome: e.target.value })} maxLength={60} /></Campo>
        <Campo rotulo="Usuário (login)" dica="Minúsculo, sem espaço e sem acento. Ex.: safyra">
          <input value={f.usuario} onChange={(e) => up({ usuario: e.target.value.toLowerCase().replace(/\s/g, '') })} autoCapitalize="none" autoCorrect="off" maxLength={30} />
        </Campo>
        <Campo rotulo="Perfil">
          <select value={f.papel} onChange={(e) => up({ papel: e.target.value as 'admin' | 'vendedor', vende: e.target.value === 'vendedor' ? true : f.vende })}>
            <option value="vendedor">Vendedor — vê só o próprio painel</option>
            <option value="admin">Administrador — acesso total</option>
          </select>
        </Campo>
        {f.papel === 'admin' && <Alternar ligado={f.vende} onChange={(v) => up({ vende: v })} rotulo="Também vende?" sub="Aparece na lista de vendedores, metas e ranking" />}
        {u && <Alternar ligado={f.ativo} onChange={(v) => up({ ativo: v })} rotulo="Acesso ativo" sub="Desative quando a pessoa sair da loja (o histórico continua)" />}
        <Campo rotulo={u ? 'Nova senha provisória' : 'Senha provisória'} opcional={!!u} dica="A pessoa troca no primeiro acesso. Mínimo 6 caracteres.">
          <input value={f.senha} onChange={(e) => up({ senha: e.target.value })} autoComplete="new-password" />
        </Campo>
      </div>
    </Folha>
  )
}

// =====================================================================  PRODUTOS
export function Produtos() {
  const { produtos, recarregarBase } = useApp()
  const [editar, setEditar] = useState<Produto | 'novo' | null>(null)
  const grupos: Record<string, Produto[]> = {}
  produtos.forEach((p) => (grupos[p.categoria] ||= []).push(p))
  return (
    <div className="pagina pagina-estreita">
      <Cabecalho titulo="Produtos" sub="Preço de tabela, margem e promoções usados na venda" voltar={() => ir('mais')}
        acao={<Botao variante="primario" tam="p" icone="plus" onClick={() => setEditar('novo')}>Novo</Botao>} />
      {produtos.length === 0 ? <Vazio titulo="Nenhum produto" /> : Object.entries(grupos).map(([cat, lista]) => (
        <Card key={cat} titulo={cat}>
          <ul className="lista-simples">
            {lista.map((p) => (
              <li key={p.id} className="card-click" onClick={() => setEditar(p)}>
                <div className="ls-corpo">
                  <strong className={p.ativo ? '' : 'riscado'}>{p.nome}</strong>
                  <span className="muted mini">
                    {p.preco != null ? <>Tabela <b className="prod-preco">{dinheiro(p.preco)}</b>{p.preco_minimo != null && <> · mínimo {dinheiro(p.preco_minimo)}</>}</> : 'Sem preço cadastrado'}
                  </span>
                  <span className="selos">
                    {p.promo_leve && <Selo cor="ok">leve {p.promo_leve}, pague {p.promo_pague}</Selo>}
                    {p.ajustavel && <Selo cor="info">costuma ter ajuste</Selo>}
                    {!p.ativo && <Selo cor="perigo">oculto</Selo>}
                  </span>
                </div>
                <Icone nome="editar" tam={18} />
              </li>
            ))}
          </ul>
        </Card>
      ))}
      {editar && <FormProduto p={editar === 'novo' ? null : editar} categorias={Object.keys(grupos)} fechar={() => setEditar(null)} aoSalvar={recarregarBase} />}
    </div>
  )
}

function FormProduto({ p, categorias, fechar, aoSalvar }: { p: Produto | null; categorias: string[]; fechar: () => void; aoSalvar: () => void }) {
  const toast = useToast()
  const txt = (n: number | null | undefined) => (n == null ? '' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
  const [f, setF] = useState({
    nome: p?.nome || '', categoria: p?.categoria || '', ajustavel: p?.ajustavel ?? false, ativo: p?.ativo ?? true, ordem: String(p?.ordem ?? 100),
    preco: txt(p?.preco), preco_minimo: txt(p?.preco_minimo),
    promo: !!p?.promo_leve, promo_leve: String(p?.promo_leve ?? 4), promo_pague: String(p?.promo_pague ?? 3),
  })
  const [salvando, setSalvando] = useState(false)
  const up = (x: Partial<typeof f>) => setF((y) => ({ ...y, ...x }))
  const preco = lerDinheiro(f.preco)
  const minimo = lerDinheiro(f.preco_minimo)
  const margem = preco && minimo !== null && minimo <= preco ? preco - minimo : null
  const leve = Number(f.promo_leve) || 0
  const pague = Number(f.promo_pague) || 0
  const promoOk = !f.promo || (pague >= 1 && leve > pague && leve <= 20)

  async function salvar() {
    if (f.preco.trim() && preco === null) return toast('Preço de tabela inválido', 'erro')
    if (f.preco_minimo.trim() && minimo === null) return toast('Preço mínimo inválido', 'erro')
    if (!promoOk) return toast('Promoção inválida: o “leve” precisa ser maior que o “pague” (ex.: leve 4, pague 3)', 'erro')
    setSalvando(true)
    try {
      await rpc('salvar_produto', {
        p_dados: {
          nome: f.nome, categoria: f.categoria, ajustavel: f.ajustavel, ativo: f.ativo, id: p?.id || null, ordem: Number(f.ordem) || 100,
          preco: f.preco.trim() ? preco : null, preco_minimo: f.preco_minimo.trim() ? minimo : null,
          promo_leve: f.promo ? leve : null, promo_pague: f.promo ? pague : null,
        },
      })
      toast(p ? 'Produto atualizado' : 'Produto cadastrado')
      fechar()
      aoSalvar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }
  const dinheiroInput = (k: 'preco' | 'preco_minimo') => (
    <div className="input-prefixo">
      <span>R$</span>
      <input inputMode="decimal" value={f[k]} placeholder="0,00" onChange={(e) => up({ [k]: e.target.value.replace(/[^\d.,]/g, '') } as Partial<typeof f>)} />
    </div>
  )
  return (
    <Folha aberta fechar={fechar} titulo={p ? 'Editar produto' : 'Novo produto'}
      rodape={<Botao variante="primario" bloco tam="g" carregando={salvando} onClick={salvar}>Salvar</Botao>}>
      <div className="form">
        <Campo rotulo="Nome"><input value={f.nome} onChange={(e) => up({ nome: e.target.value })} maxLength={80} /></Campo>
        <Campo rotulo="Categoria" dica="Ex.: Camisas, Camisetas, Alfaiataria, Calçados">
          <input list="cats" value={f.categoria} onChange={(e) => up({ categoria: e.target.value })} maxLength={40} />
          <datalist id="cats">{[...new Set([...categorias, 'Calçados'])].map((c) => <option key={c} value={c} />)}</datalist>
        </Campo>
        <div className="grade-2">
          <Campo rotulo="Preço de tabela" opcional dica="Já vem preenchido na venda">{dinheiroInput('preco')}</Campo>
          <Campo rotulo="Preço mínimo" opcional dica="Até onde dá para negociar" erro={preco !== null && minimo !== null && minimo > preco ? 'Maior que o de tabela' : null}>{dinheiroInput('preco_minimo')}</Campo>
        </div>
        {margem !== null && preco ? (
          <p className="muted mini">Margem para negociar: <b>{dinheiro(margem)}</b> ({Math.round((margem / preco) * 1000) / 10}% do preço). Abaixo do mínimo, a venda mostra um alerta.</p>
        ) : null}
        <Alternar ligado={f.promo} onChange={(v) => up({ promo: v })} rotulo="Promoção leve e pague" sub="Ex.: leve 4, pague 3 — a peça extra sai de brinde e conta como vendida" />
        {f.promo && (
          <>
            <div className="grade-2">
              <Campo rotulo="Leve" erro={!promoOk ? 'Leve precisa ser maior' : null}>
                <input inputMode="numeric" value={f.promo_leve} onChange={(e) => up({ promo_leve: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
              </Campo>
              <Campo rotulo="Pague">
                <input inputMode="numeric" value={f.promo_pague} onChange={(e) => up({ promo_pague: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
              </Campo>
            </div>
            {promoOk && <p className="aviso-suave mini"><Icone nome="presente" tam={14} /> A cada {pague} {pague === 1 ? 'peça paga' : 'peças pagas'}, o cliente leva {leve - pague === 1 ? 'mais 1 de brinde' : `mais ${leve - pague} de brinde`} ({leve} no total). Na venda, o sistema oferece o brinde sozinho.</p>}
          </>
        )}
        <Alternar ligado={f.ajustavel} onChange={(v) => up({ ajustavel: v })} rotulo="Costuma precisar de ajuste" sub="Ex.: terno, calça social — o sistema lembra de perguntar" />
        <Alternar ligado={f.ativo} onChange={(v) => up({ ativo: v })} rotulo="Disponível para venda" sub="Desative para esconder sem perder o histórico" />
        <Campo rotulo="Ordem na lista" dica="Números menores aparecem primeiro"><input inputMode="numeric" value={f.ordem} onChange={(e) => up({ ordem: e.target.value.replace(/\D/g, '') })} /></Campo>
      </div>
    </Folha>
  )
}

// =====================================================================  CONTA
export function Conta() {
  const { usuario, admin, sair } = useApp()
  return (
    <div className="pagina pagina-estreita">
      <Cabecalho titulo="Minha conta" voltar={() => ir('mais')} />
      <Card>
        <div className="cli">
          <span className="avatar avatar-g">{usuario?.nome?.[0]}</span>
          <div className="cli-corpo">
            <strong>{usuario?.nome}</strong>
            <span className="muted">usuário: {usuario?.usuario}</span>
            <Selo cor={admin ? 'ok' : 'neutro'}>{admin ? 'Administrador' : 'Vendedor'}</Selo>
          </div>
        </div>
      </Card>
      <Card titulo={<><Icone nome="chave" tam={18} /> Trocar senha</>}>
        <FormSenha />
      </Card>
      <Card titulo={<><Icone nome="instalar" tam={18} /> Usar como aplicativo</>}>
        <p className="muted mini"><b>iPhone:</b> no Safari, toque em Compartilhar › “Adicionar à Tela de Início”.</p>
        <p className="muted mini"><b>Android:</b> no Chrome, toque no menu ⋮ › “Instalar app” ou “Adicionar à tela inicial”.</p>
      </Card>
      <Botao variante="fantasma" icone="sair" bloco onClick={sair}>Sair da conta</Botao>
    </div>
  )
}

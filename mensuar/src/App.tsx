import { Component, type ReactNode } from 'react'
import { AppProvider, ToastProvider, useApp, useRota } from './lib/store'
import { ConfirmProvider, Carregando, Vazio, Botao } from './components/ui'
import { Layout } from './components/Layout'
import { Login, TrocaObrigatoria } from './pages/Login'
import { Inicio } from './pages/Inicio'
import { NovaVenda } from './pages/NovaVenda'
import { Vendas } from './pages/Vendas'
import { Ajustes } from './pages/Ajustes'
import { ClienteDetalhe, Clientes } from './pages/Clientes'
import { Conta, Equipe, Mais, Metas, Produtos } from './pages/Gestao'
import { Lembretes } from './pages/Lembretes'
import { Cashback } from './pages/Cashback'
import { Delta } from './pages/Delta'
import { Configuracoes } from './pages/Config'
import { NovaTroca, Trocas } from './pages/Trocas'

function Rotas() {
  const { usuario, admin, carregando, vendedores } = useApp()
  const rota = useRota()
  if (!usuario) return <Login />
  if (usuario.trocar_senha) return <TrocaObrigatoria />
  if (carregando && !vendedores.length) return <div className="tela-cheia"><Carregando texto="Abrindo o sistema…" /></div>

  const [raiz, param] = rota.split('/')
  const soAdmin = ['nova-venda', 'nova-troca', 'metas', 'equipe', 'produtos', 'config', 'aniversarios', 'cashback']
  let pagina: JSX.Element
  if (soAdmin.includes(raiz) && !admin) pagina = <Inicio />
  else switch (raiz) {
    case 'inicio': pagina = <Inicio />; break
    case 'nova-venda': pagina = <NovaVenda />; break
    case 'vendas': pagina = <Vendas />; break
    case 'ajustes': pagina = <Ajustes />; break
    case 'clientes': pagina = param ? <ClienteDetalhe key={param} id={param} /> : <Clientes />; break
    case 'mais': pagina = <Mais />; break
    case 'metas': pagina = <Metas />; break
    case 'equipe': pagina = <Equipe />; break
    case 'produtos': pagina = <Produtos />; break
    case 'conta': pagina = <Conta />; break
    case 'lembretes': pagina = <Lembretes key="pos" aba="pos" />; break
    case 'aniversarios': pagina = <Lembretes key="aniv" aba="aniv" />; break
    case 'cashback': pagina = <Cashback />; break
    case 'delta': pagina = <Delta />; break
    case 'config': pagina = <Configuracoes />; break
    case 'trocas': pagina = <Trocas />; break
    case 'nova-troca': pagina = <NovaTroca key={param || 'nova'} clienteId={param} />; break
    default:
      pagina = (
        <div className="pagina"><Vazio titulo="Página não encontrada"><Botao onClick={() => (window.location.hash = '/inicio')}>Ir para o início</Botao></Vazio></div>
      )
  }
  return <Layout rota={raiz}>{pagina}</Layout>
}

class Protecao extends Component<{ children: ReactNode }, { erro: boolean }> {
  state = { erro: false }
  static getDerivedStateFromError() {
    return { erro: true }
  }
  componentDidCatch(e: unknown) {
    console.error(e)
  }
  render() {
    if (!this.state.erro) return this.props.children
    return (
      <div className="tela-cheia">
        <Vazio icone="alerta" titulo="Algo deu errado nesta tela" texto="Seus dados estão salvos. Toque para voltar ao início.">
          <Botao variante="primario" onClick={() => { window.location.hash = '/inicio'; window.location.reload() }}>Voltar ao início</Botao>
        </Vazio>
      </div>
    )
  }
}

export default function App() {
  return (
    <ToastProvider>
      <AppProvider>
        <ConfirmProvider>
          <Protecao>
            <Rotas />
          </Protecao>
        </ConfirmProvider>
      </AppProvider>
    </ToastProvider>
  )
}

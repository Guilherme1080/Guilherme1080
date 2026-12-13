import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { aoExpirarSessao, lerToken, lerUsuarioSalvo, limparSessao, rpc, salvarSessao } from './api'
import { hojeSP } from './format'
import type { Ajuste, Config, Contadores, DadosBase, Produto, Usuario, Vendedor } from './types'

// ---------------------------------------------------------------- Rotas (hash)
export function useRota() {
  const ler = () => (window.location.hash.replace(/^#\/?/, '') || 'inicio').split('?')[0]
  const [rota, setRota] = useState(ler)
  useEffect(() => {
    const f = () => {
      setRota(ler())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return rota
}
export function ir(rota: string) {
  window.location.hash = '/' + rota
}

// ---------------------------------------------------------------- Toast
type Toast = { id: number; msg: string; tipo: 'ok' | 'erro' | 'info' }
const ToastCtx = createContext<(msg: string, tipo?: Toast['tipo']) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<Toast[]>([])
  const mostrar = useCallback((msg: string, tipo: Toast['tipo'] = 'ok') => {
    const id = Date.now() + Math.random()
    setLista((l) => [...l.slice(-2), { id, msg, tipo }])
    setTimeout(() => setLista((l) => l.filter((t) => t.id !== id)), tipo === 'erro' ? 6000 : 3200)
  }, [])
  return (
    <ToastCtx.Provider value={mostrar}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {lista.map((t) => (
          <div key={t.id} className={`toast toast-${t.tipo}`} onClick={() => setLista((l) => l.filter((x) => x.id !== t.id))}>
            {t.msg}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

// ---------------------------------------------------------------- Sessão + dados base
export const CONFIG_PADRAO: Config = {
  cashback_ativo: true,
  cashback_pct: 10,
  cashback_min_pago_pct: 63,
  cashback_validade_dias: 45,
  delta_pct: 3,
  delta_formas: ['Pix'],
  delta_fotos_dias: 20,
  lembretes: {
    agradecimento: { ativo: true, dias: 4 },
    oferta: { ativo: true, dias: 15 },
    chopp: { ativo: true, dias: 30 },
    cashback: { ativo: true, dias: 45 },
  },
  lembretes_atraso_max: 10,
  aniversario_antecedencia: 7,
  mensagens: {},
}
const CONTADORES_ZERO: Contadores = { lembretes: 0, aniversarios: 0, delta_pedidos: 0, delta_saldo: 0, delta_prazo: null, delta_vencendo: 0 }

interface AppCtx {
  usuario: Usuario | null
  admin: boolean
  hoje: string
  vendedores: Vendedor[]
  produtos: Produto[]
  ajustesAbertos: Ajuste[]
  config: Config
  contadores: Contadores
  carregando: boolean
  entrar: (token: string, u: Usuario) => void
  sair: () => Promise<void>
  atualizarUsuario: (u: Usuario) => void
  recarregarBase: () => Promise<void>
  recarregarAjustes: () => Promise<void>
  recarregarContadores: () => Promise<void>
}
const Ctx = createContext<AppCtx>(null as unknown as AppCtx)
export const useApp = () => useContext(Ctx)

export function AppProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(() => (lerToken() ? lerUsuarioSalvo<Usuario>() : null))
  const [base, setBase] = useState<DadosBase | null>(null)
  const [ajustesAbertos, setAjustes] = useState<Ajuste[]>([])
  const [contadores, setContadores] = useState<Contadores>(CONTADORES_ZERO)
  const [carregando, setCarregando] = useState<boolean>(!!usuario)
  const token = useRef(lerToken())

  const sairLocal = useCallback(() => {
    limparSessao()
    token.current = null
    setUsuario(null)
    setBase(null)
    setAjustes([])
    setContadores(CONTADORES_ZERO)
  }, [])

  useEffect(() => aoExpirarSessao(sairLocal), [sairLocal])

  const recarregarBase = useCallback(async () => {
    const b = await rpc<DadosBase>('dados_base')
    setBase(b)
    setUsuario(b.usuario)
    salvarSessao(lerToken() || '', b.usuario)
  }, [])

  const recarregarAjustes = useCallback(async () => {
    try {
      setAjustes(await rpc<Ajuste[]>('listar_ajustes', { p_filtro: 'abertos' }))
    } catch {
      /* silencioso: badge apenas */
    }
  }, [])

  const recarregarContadores = useCallback(async () => {
    try {
      setContadores(await rpc<Contadores>('contadores'))
    } catch {
      /* silencioso: badge apenas */
    }
  }, [])

  useEffect(() => {
    if (!usuario) return
    let vivo = true
    setCarregando(true)
    recarregarBase()
      .catch(() => {})
      .finally(() => vivo && setCarregando(false))
    recarregarAjustes()
    recarregarContadores()
    const atualizar = () => {
      if (document.visibilityState !== 'visible') return
      recarregarAjustes()
      recarregarContadores()
    }
    const t = setInterval(atualizar, 120000)
    document.addEventListener('visibilitychange', atualizar)
    return () => {
      vivo = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', atualizar)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario?.id])

  const valor = useMemo<AppCtx>(
    () => ({
      usuario,
      admin: usuario?.papel === 'admin',
      hoje: base?.hoje || hojeSP(),
      vendedores: base?.vendedores || [],
      produtos: base?.produtos || [],
      ajustesAbertos,
      config: { ...CONFIG_PADRAO, ...(base?.config || {}) },
      contadores,
      carregando,
      entrar: (t, u) => {
        salvarSessao(t, u)
        token.current = t
        setUsuario(u)
      },
      sair: async () => {
        try {
          await rpc('logout')
        } catch {
          /* ignora */
        }
        sairLocal()
        window.location.hash = ''
      },
      atualizarUsuario: (u) => {
        salvarSessao(lerToken() || '', u)
        setUsuario(u)
      },
      recarregarBase,
      recarregarAjustes,
      recarregarContadores,
    }),
    [usuario, base, ajustesAbertos, contadores, carregando, sairLocal, recarregarBase, recarregarAjustes, recarregarContadores],
  )
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

// ---------------------------------------------------------------- Carregamento de dados
export function useDados<T>(fn: () => Promise<T>, deps: unknown[], opts: { intervalo?: number } = {}) {
  const [dados, setDados] = useState<T | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  const seq = useRef(0)
  const fnRef = useRef(fn)
  fnRef.current = fn

  const carregar = useCallback(async (silencioso = false) => {
    const minha = ++seq.current
    if (!silencioso) setCarregando(true)
    try {
      const r = await fnRef.current()
      if (minha === seq.current) {
        setDados(r)
        setErro(null)
      }
    } catch (e) {
      if (minha === seq.current && !silencioso) setErro((e as Error).message)
    } finally {
      if (minha === seq.current) setCarregando(false)
    }
  }, [])

  useEffect(() => {
    carregar()
    if (!opts.intervalo) return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') carregar(true)
    }, opts.intervalo)
    const vis = () => document.visibilityState === 'visible' && carregar(true)
    document.addEventListener('visibilitychange', vis)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', vis)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return { dados, erro, carregando, recarregar: carregar, setDados }
}

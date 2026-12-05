// Comunicação com o banco (Supabase / PostgREST RPC).
const URL_BASE = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '') || ''
const CHAVE = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || ''

export const apiConfigurada = Boolean(URL_BASE && CHAVE)

export class ApiError extends Error {}

const SESSAO_KEY = 'mensuar:sessao'
let onSessaoExpirada: (() => void) | null = null
export function aoExpirarSessao(fn: () => void) {
  onSessaoExpirada = fn
}

export function lerToken(): string | null {
  try {
    const raw = localStorage.getItem(SESSAO_KEY)
    return raw ? (JSON.parse(raw).token as string) : null
  } catch {
    return null
  }
}

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}, comToken = true): Promise<T> {
  if (!apiConfigurada) throw new ApiError('Sistema sem conexão com o banco configurada.')
  const body = comToken ? { p_token: lerToken() ?? '', ...args } : args
  const headers: Record<string, string> = { 'Content-Type': 'application/json', apikey: CHAVE }
  // Chaves antigas (JWT) também vão no Authorization; as novas (sb_publishable_) só no apikey.
  if (CHAVE.startsWith('eyJ')) headers.Authorization = `Bearer ${CHAVE}`

  let res: Response
  try {
    res = await fetch(`${URL_BASE}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(body) })
  } catch {
    throw new ApiError('Sem conexão com a internet. Verifique e tente de novo.')
  }
  let data: unknown = null
  const texto = await res.text()
  try {
    data = texto ? JSON.parse(texto) : null
  } catch {
    data = null
  }
  if (!res.ok) {
    const msg = (data as { message?: string } | null)?.message || `Erro ${res.status}`
    if (msg.includes('SESSAO_EXPIRADA')) {
      onSessaoExpirada?.()
      throw new ApiError('Sua sessão expirou. Entre novamente.')
    }
    if (res.status >= 500) throw new ApiError('O servidor está instável. Tente de novo em instantes.')
    throw new ApiError(msg)
  }
  return data as T
}

export function salvarSessao(token: string, usuario: unknown) {
  localStorage.setItem(SESSAO_KEY, JSON.stringify({ token, usuario }))
}
export function limparSessao() {
  localStorage.removeItem(SESSAO_KEY)
}
export function lerUsuarioSalvo<T>(): T | null {
  try {
    const raw = localStorage.getItem(SESSAO_KEY)
    return raw ? (JSON.parse(raw).usuario as T) : null
  } catch {
    return null
  }
}

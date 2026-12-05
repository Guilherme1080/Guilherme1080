import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Icone } from './Icone'
import { mesNome } from '../lib/format'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

// ---------------------------------------------------------------- Botões
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: 'primario' | 'secundario' | 'fantasma' | 'perigo' | 'whats'
  tam?: 'p' | 'm' | 'g'
  icone?: string
  carregando?: boolean
  bloco?: boolean
}
export function Botao({ variante = 'secundario', tam = 'm', icone, carregando, bloco, className, children, disabled, ...r }: BtnProps) {
  return (
    <button
      type="button"
      {...r}
      disabled={disabled || carregando}
      className={cx('btn', `btn-${variante}`, `btn-${tam}`, bloco && 'btn-bloco', className)}
    >
      {carregando ? <span className="spin" /> : icone ? <Icone nome={icone} tam={tam === 'p' ? 16 : 18} /> : null}
      {children && <span className="btn-txt">{children}</span>}
    </button>
  )
}

export function LinkWhats({ href, children, onClick, tam = 'm', bloco }: { href: string | null; children?: ReactNode; onClick?: () => void; tam?: 'p' | 'm' | 'g'; bloco?: boolean }) {
  if (!href) return null
  return (
    <a className={cx('btn btn-whats', `btn-${tam}`, bloco && 'btn-bloco')} href={href} target="_blank" rel="noopener noreferrer" onClick={onClick}>
      <Icone nome="whatsapp" tam={tam === 'p' ? 16 : 18} />
      {children && <span className="btn-txt">{children}</span>}
    </a>
  )
}

// ---------------------------------------------------------------- Estrutura
export function Card({ titulo, acao, children, className, onClick }: { titulo?: ReactNode; acao?: ReactNode; children?: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <section className={cx('card', onClick && 'card-click', className)} onClick={onClick}>
      {(titulo || acao) && (
        <header className="card-cab">
          {titulo && <h2 className="card-titulo">{titulo}</h2>}
          {acao && <div className="card-acao">{acao}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

export function Cabecalho({ titulo, sub, voltar, acao }: { titulo: string; sub?: ReactNode; voltar?: () => void; acao?: ReactNode }) {
  return (
    <div className="pag-cab">
      {voltar && (
        <button className="icone-btn" onClick={voltar} aria-label="Voltar">
          <Icone nome="esquerda" tam={22} />
        </button>
      )}
      <div className="pag-cab-txt">
        <h1>{titulo}</h1>
        {sub && <p className="muted">{sub}</p>}
      </div>
      {acao && <div className="pag-cab-acao">{acao}</div>}
    </div>
  )
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <div className="carregando">
      <span className="spin spin-g" />
      <span className="muted">{texto}</span>
    </div>
  )
}

export function Erro({ msg, tentar }: { msg: string; tentar?: () => void }) {
  return (
    <div className="erro-box">
      <Icone nome="alerta" />
      <div>
        <p>{msg}</p>
        {tentar && (
          <Botao tam="p" icone="atualizar" onClick={tentar}>
            Tentar de novo
          </Botao>
        )}
      </div>
    </div>
  )
}

export function Vazio({ icone = 'caixa', titulo, texto, children }: { icone?: string; titulo: string; texto?: string; children?: ReactNode }) {
  return (
    <div className="vazio">
      <div className="vazio-ic">
        <Icone nome={icone} tam={26} />
      </div>
      <strong>{titulo}</strong>
      {texto && <p className="muted">{texto}</p>}
      {children}
    </div>
  )
}

export function Selo({ cor = 'neutro', children }: { cor?: string; children: ReactNode }) {
  return <span className={`selo selo-${cor}`}>{children}</span>
}

export function Barra({ valor, cor, alto }: { valor: number; cor?: string; alto?: boolean }) {
  const v = Math.max(0, Math.min(1, valor || 0))
  return (
    <div className={cx('barra', alto && 'barra-alta')} role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('barra-fill', cor && `barra-${cor}`)} style={{ width: `${v * 100}%` }} />
    </div>
  )
}

export function Stat({ rotulo, valor, sub, destaque }: { rotulo: string; valor: ReactNode; sub?: ReactNode; destaque?: boolean }) {
  return (
    <div className={cx('stat', destaque && 'stat-destaque')}>
      <span className="stat-rot">{rotulo}</span>
      <strong className="stat-val">{valor}</strong>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  )
}

// ---------------------------------------------------------------- Formulário
export function Campo({ rotulo, dica, erro, children, opcional }: { rotulo?: string; dica?: ReactNode; erro?: string | null; children: ReactNode; opcional?: boolean }) {
  return (
    <label className={cx('campo', erro && 'campo-erro')}>
      {rotulo && (
        <span className="campo-rot">
          {rotulo} {opcional && <em className="muted">(opcional)</em>}
        </span>
      )}
      {children}
      {erro ? <span className="campo-msg erro-txt">{erro}</span> : dica ? <span className="campo-msg muted">{dica}</span> : null}
    </label>
  )
}

export function Alternar({ ligado, onChange, rotulo, sub }: { ligado: boolean; onChange: (v: boolean) => void; rotulo: ReactNode; sub?: ReactNode }) {
  return (
    <button type="button" className={cx('alternar', ligado && 'on')} onClick={() => onChange(!ligado)} aria-pressed={ligado}>
      <span className="alternar-txt">
        <span>{rotulo}</span>
        {sub && <small className="muted">{sub}</small>}
      </span>
      <span className="alternar-trilho">
        <span className="alternar-bola" />
      </span>
    </button>
  )
}

export function Chips<T extends string>({ opcoes, valor, onChange, multi, colunas }: {
  opcoes: { v: T; r: ReactNode }[]
  valor: T | T[] | null
  onChange: (v: T) => void
  multi?: boolean
  colunas?: number
}) {
  const ativo = (v: T) => (multi ? (valor as T[]).includes(v) : valor === v)
  return (
    <div className={cx('chips', !!colunas && 'chips-grade')} style={colunas ? ({ '--cols': colunas } as React.CSSProperties) : undefined}>
      {opcoes.map((o) => (
        <button type="button" key={o.v} className={cx('chip', ativo(o.v) && 'chip-on')} onClick={() => onChange(o.v)} aria-pressed={ativo(o.v)}>
          {multi && ativo(o.v) && <Icone nome="check" tam={14} />}
          {o.r}
        </button>
      ))}
    </div>
  )
}

export function Segmentos<T extends string>({ opcoes, valor, onChange }: { opcoes: { v: T; r: ReactNode }[]; valor: T; onChange: (v: T) => void }) {
  return (
    <div className="segmentos" role="tablist">
      {opcoes.map((o) => (
        <button type="button" role="tab" aria-selected={valor === o.v} key={o.v} className={cx('seg', valor === o.v && 'seg-on')} onClick={() => onChange(o.v)}>
          {o.r}
        </button>
      ))}
    </div>
  )
}

export function Busca({ valor, onChange, placeholder = 'Buscar…' }: { valor: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="busca">
      <Icone nome="busca" tam={18} />
      <input type="search" value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} enterKeyHint="search" autoComplete="off" />
      {valor && (
        <button type="button" className="busca-limpar" onClick={() => onChange('')} aria-label="Limpar">
          <Icone nome="fechar" tam={16} />
        </button>
      )}
    </div>
  )
}

export function Passo({ n, titulo, children, extra }: { n: number; titulo: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <section className="card passo">
      <header className="passo-cab">
        <span className="passo-n">{n}</span>
        <h2>{titulo}</h2>
        {extra && <div className="passo-extra">{extra}</div>}
      </header>
      {children}
    </section>
  )
}

export function NavMes({ ano, mes, onChange, max }: { ano: number; mes: number; onChange: (a: number, m: number) => void; max?: { ano: number; mes: number } }) {
  const mover = (d: number) => {
    let m = mes + d
    let a = ano
    if (m < 1) (m = 12), a--
    if (m > 12) (m = 1), a++
    onChange(a, m)
  }
  const noMax = max && (ano > max.ano || (ano === max.ano && mes >= max.mes))
  return (
    <div className="nav-mes">
      <button className="icone-btn" onClick={() => mover(-1)} aria-label="Mês anterior">
        <Icone nome="esquerda" />
      </button>
      <span>{mesNome(ano, mes)}</span>
      <button className="icone-btn" onClick={() => mover(1)} aria-label="Próximo mês" disabled={!!noMax}>
        <Icone nome="direita" />
      </button>
    </div>
  )
}

// ---------------------------------------------------------------- Folha (modal / bottom sheet)
export function Folha({ aberta, fechar, titulo, children, rodape, larga }: { aberta: boolean; fechar: () => void; titulo: ReactNode; children: ReactNode; rodape?: ReactNode; larga?: boolean }) {
  const id = useId()
  useEffect(() => {
    if (!aberta) return
    const y = window.scrollY
    document.body.classList.add('travado')
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar()
    window.addEventListener('keydown', esc)
    return () => {
      document.body.classList.remove('travado')
      window.removeEventListener('keydown', esc)
      window.scrollTo(0, y)
    }
  }, [aberta, fechar])
  if (!aberta) return null
  return (
    <div className="folha-fundo" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <div className={cx('folha', larga && 'folha-larga')} role="dialog" aria-modal="true" aria-labelledby={id}>
        <header className="folha-cab">
          <h2 id={id}>{titulo}</h2>
          <button className="icone-btn" onClick={fechar} aria-label="Fechar">
            <Icone nome="fechar" />
          </button>
        </header>
        <div className="folha-corpo">{children}</div>
        {rodape && <footer className="folha-rodape">{rodape}</footer>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Confirmação
type ConfirmOpts = { titulo: string; texto?: ReactNode; ok?: string; perigo?: boolean; pedirMotivo?: string }
type ConfirmFn = (o: ConfirmOpts) => Promise<false | { motivo: string }>
const ConfirmCtx = createContext<ConfirmFn>(async () => false)
export const useConfirmar = () => useContext(ConfirmCtx)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOpts | null>(null)
  const [motivo, setMotivo] = useState('')
  const resolver = useRef<(v: false | { motivo: string }) => void>()
  const confirmar = useCallback<ConfirmFn>((o) => {
    setOpts(o)
    setMotivo('')
    return new Promise((res) => (resolver.current = res))
  }, [])
  const fim = (v: false | { motivo: string }) => {
    resolver.current?.(v)
    setOpts(null)
  }
  return (
    <ConfirmCtx.Provider value={confirmar}>
      {children}
      <Folha
        aberta={!!opts}
        fechar={() => fim(false)}
        titulo={opts?.titulo}
        rodape={
          <div className="linha-btns">
            <Botao onClick={() => fim(false)}>Voltar</Botao>
            <Botao variante={opts?.perigo ? 'perigo' : 'primario'} onClick={() => fim({ motivo })}>
              {opts?.ok || 'Confirmar'}
            </Botao>
          </div>
        }
      >
        {opts?.texto && <div className="confirm-txt">{opts.texto}</div>}
        {opts?.pedirMotivo && (
          <Campo rotulo={opts.pedirMotivo} opcional>
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} />
          </Campo>
        )}
      </Folha>
    </ConfirmCtx.Provider>
  )
}

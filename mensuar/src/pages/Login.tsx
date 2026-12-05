import { useState } from 'react'
import { apiConfigurada, rpc } from '../lib/api'
import { useApp, useToast } from '../lib/store'
import { Botao, Campo } from '../components/ui'
import { Icone } from '../components/Icone'
import type { Usuario } from '../lib/types'

export function Login() {
  const { entrar } = useApp()
  const [usuario, setUsuario] = useState('')
  const [senha, setSenha] = useState('')
  const [ver, setVer] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (!usuario.trim() || !senha) return setErro('Preencha usuário e senha')
    setEnviando(true)
    setErro(null)
    try {
      const r = await rpc<{ token?: string; usuario?: Usuario; erro?: string }>('login', { p_usuario: usuario.trim(), p_senha: senha }, false)
      if (r.erro || !r.token || !r.usuario) setErro(r.erro || 'Não foi possível entrar')
      else entrar(r.token, r.usuario)
    } catch (err) {
      setErro((err as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="login">
      <div className="login-marca">
        <div className="login-logo">
          <img src="/logo-t.png" alt="Mens Wear" />
        </div>
        <h1>MENS WEAR</h1>
        <p className="muted">Sistema da loja</p>
      </div>
      <form className="login-form" onSubmit={enviar}>
        {!apiConfigurada && <div className="erro-box">Banco de dados ainda não configurado neste site.</div>}
        <Campo rotulo="Usuário">
          <input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" placeholder="ex.: gabriel" />
        </Campo>
        <Campo rotulo="Senha">
          <div className="input-acao">
            <input type={ver ? 'text' : 'password'} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" />
            <button type="button" className="icone-btn" onClick={() => setVer(!ver)} aria-label={ver ? 'Esconder senha' : 'Mostrar senha'}>
              <Icone nome={ver ? 'olhoFechado' : 'olho'} />
            </button>
          </div>
        </Campo>
        {erro && <p className="erro-txt">{erro}</p>}
        <Botao type="submit" variante="primario" tam="g" bloco carregando={enviando}>
          Entrar
        </Botao>
      </form>
      <p className="login-rodape muted">© {new Date().getFullYear()} Mens Wear</p>
    </div>
  )
}

export function FormSenha({ obrigatorio, aoSalvar }: { obrigatorio?: boolean; aoSalvar?: () => void }) {
  const { atualizarUsuario } = useApp()
  const toast = useToast()
  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [conf, setConf] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    if (nova.length < 6) return setErro('A nova senha precisa ter pelo menos 6 caracteres')
    if (nova !== conf) return setErro('As senhas não conferem')
    setEnviando(true)
    try {
      const u = await rpc<Usuario>('trocar_senha', { p_atual: atual, p_nova: nova })
      atualizarUsuario(u)
      toast('Senha alterada com sucesso')
      setAtual('')
      setNova('')
      setConf('')
      aoSalvar?.()
    } catch (err) {
      setErro((err as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form className="form" onSubmit={enviar}>
      {obrigatorio && <p className="muted">Por segurança, crie uma senha só sua antes de continuar.</p>}
      <Campo rotulo={obrigatorio ? 'Senha que você recebeu' : 'Senha atual'}>
        <input type="password" value={atual} onChange={(e) => setAtual(e.target.value)} autoComplete="current-password" />
      </Campo>
      <Campo rotulo="Nova senha" dica="Mínimo de 6 caracteres">
        <input type="password" value={nova} onChange={(e) => setNova(e.target.value)} autoComplete="new-password" />
      </Campo>
      <Campo rotulo="Repita a nova senha">
        <input type="password" value={conf} onChange={(e) => setConf(e.target.value)} autoComplete="new-password" />
      </Campo>
      {erro && <p className="erro-txt">{erro}</p>}
      <Botao type="submit" variante="primario" bloco tam="g" carregando={enviando}>
        Salvar nova senha
      </Botao>
    </form>
  )
}

export function TrocaObrigatoria() {
  const { sair, usuario } = useApp()
  return (
    <div className="login">
      <div className="login-marca">
        <div className="login-logo login-logo-p">
          <img src="/logo-t.png" alt="Mens Wear" />
        </div>
        <h1 className="h-menor">Olá, {usuario?.nome}!</h1>
      </div>
      <div className="login-form">
        <FormSenha obrigatorio />
        <Botao variante="fantasma" bloco onClick={sair}>
          Sair
        </Botao>
      </div>
    </div>
  )
}

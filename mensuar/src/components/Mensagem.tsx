import { useEffect, useState } from 'react'
import { linkWhatsApp } from '../lib/whatsapp'
import { foneBR } from '../lib/format'
import { useToast } from '../lib/store'
import { Botao, Folha, LinkWhats, cx } from './ui'
import { Icone } from './Icone'

/** Mostra a mensagem pronta (resumida) com botão para enviar no WhatsApp e opção de editar antes. */
export function EnviarMensagem({
  fone, texto, rotulo = 'Enviar no WhatsApp', titulo = 'Mensagem', onEnviado, tam = 'm', semPrevia, bloco,
}: {
  fone: string | null | undefined
  texto: string
  rotulo?: string
  titulo?: string
  onEnviado?: () => void
  tam?: 'p' | 'm' | 'g'
  semPrevia?: boolean
  bloco?: boolean
}) {
  const [editar, setEditar] = useState(false)
  const [txt, setTxt] = useState(texto)
  useEffect(() => setTxt(texto), [texto])
  const link = linkWhatsApp(fone, txt)

  return (
    <>
      {!semPrevia && <PreviaMsg texto={txt} onEditar={() => setEditar(true)} />}
      <div className="msg-acoes">
        {link ? (
          <LinkWhats href={link} tam={tam} bloco={bloco} onClick={onEnviado}>{rotulo}</LinkWhats>
        ) : (
          <span className="muted mini">Cliente sem WhatsApp cadastrado</span>
        )}
        {semPrevia && <Botao tam={tam} variante="fantasma" icone="editar" onClick={() => setEditar(true)} aria-label="Editar mensagem" />}
      </div>
      <Folha
        aberta={editar}
        fechar={() => setEditar(false)}
        titulo={titulo}
        rodape={
          <div className="linha-btns">
            <Botao onClick={() => setTxt(texto)} icone="atualizar">Original</Botao>
            {link && (
              <LinkWhats href={link} onClick={() => { setEditar(false); onEnviado?.() }}>Enviar</LinkWhats>
            )}
          </div>
        }
      >
        {fone && <p className="muted mini">Para {foneBR(fone)}. Ajuste o texto se quiser — vale só para este envio.</p>}
        <textarea className="msg-editor" value={txt} onChange={(e) => setTxt(e.target.value)} rows={12} />
      </Folha>
    </>
  )
}

export function PreviaMsg({ texto, onEditar }: { texto: string; onEditar?: () => void }) {
  const [aberta, setAberta] = useState(false)
  return (
    <div className={cx('msg-previa', aberta && 'msg-aberta')}>
      <p onClick={() => setAberta(!aberta)}>{texto}</p>
      <div className="msg-previa-rod">
        <button type="button" className="link mini" onClick={() => setAberta(!aberta)}>{aberta ? 'Recolher' : 'Ver mensagem inteira'}</button>
        {onEditar && (
          <button type="button" className="link mini" onClick={onEditar}><Icone nome="editar" tam={13} /> Editar antes de enviar</button>
        )}
      </div>
    </div>
  )
}

/** Código de cupom com botão de copiar. */
export function CodigoCupom({ codigo, grande }: { codigo: string; grande?: boolean }) {
  const toast = useToast()
  async function copiar(e: React.MouseEvent) {
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(codigo)
      toast('Código copiado')
    } catch {
      toast(codigo, 'info')
    }
  }
  return (
    <button type="button" className={cx('cupom-cod', grande && 'cupom-cod-g')} onClick={copiar} title="Copiar código">
      <span>{codigo}</span>
      <Icone nome="copiar" tam={grande ? 16 : 13} />
    </button>
  )
}

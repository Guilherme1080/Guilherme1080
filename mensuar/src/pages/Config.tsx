import { useEffect, useMemo, useRef, useState } from 'react'
import { rpc } from '../lib/api'
import { useApp, useToast } from '../lib/store'
import { dinheiro, lerDinheiro, somarDias, hojeSP } from '../lib/format'
import { FORMAS_PAGAMENTO } from '../lib/constantes'
import { CAMPOS_MSG, DESCRICAO_CAMPO, MENSAGENS_PADRAO, ROTULO_MSG, assinatura, montarMensagem, textoValidade } from '../lib/mensagens'
import type { Config as TConfig, TipoLembrete, TipoMensagem } from '../lib/types'
import { Alternar, Botao, Cabecalho, Campo, Card, Chips, cx } from '../components/ui'
import { PreviaMsg } from '../components/Mensagem'
import { INFO_LEMBRETE } from './Lembretes'

const TIPOS_LEMB: TipoLembrete[] = ['agradecimento', 'oferta', 'chopp', 'cashback']
const ORDEM_MSG: TipoMensagem[] = ['cupom', 'agradecimento', 'oferta', 'chopp', 'cashback', 'aniversario', 'aniversario_atrasado']

function Numero({ valor, onChange, sufixo, min = 0, max = 100, passo = 1 }: { valor: number; onChange: (n: number) => void; sufixo?: string; min?: number; max?: number; passo?: number }) {
  const [txt, setTxt] = useState(String(valor).replace('.', ','))
  const ref = useRef<HTMLInputElement>(null)
  // valor mudou por fora (ex.: depois de salvar): atualiza o campo se não estiver sendo editado
  useEffect(() => {
    if (document.activeElement !== ref.current) setTxt(String(valor).replace('.', ','))
  }, [valor])
  return (
    <div className="input-prefixo input-sufixo">
      <input ref={ref} inputMode="decimal" value={txt}
        onChange={(e) => {
          setTxt(e.target.value)
          const n = lerDinheiro(e.target.value)
          if (n !== null) onChange(Math.min(max, Math.max(min, Math.round(n / passo) * passo)))
        }}
        onBlur={() => setTxt(String(valor).replace('.', ','))} />
      {sufixo && <span>{sufixo}</span>}
    </div>
  )
}

export function Configuracoes() {
  const { config, recarregarBase, recarregarContadores } = useApp()
  const toast = useToast()
  const [c, setC] = useState<TConfig>(() => JSON.parse(JSON.stringify(config)))
  const [salvando, setSalvando] = useState(false)
  const [msgAberta, setMsgAberta] = useState<TipoMensagem | null>(null)
  const original = useRef(JSON.stringify(config))
  const mudou = JSON.stringify(c) !== original.current
  const up = (p: Partial<TConfig>) => setC((x) => ({ ...x, ...p }))
  const upLemb = (t: TipoLembrete, p: Partial<{ ativo: boolean; dias: number }>) =>
    setC((x) => ({ ...x, lembretes: { ...x.lembretes, [t]: { ...x.lembretes[t], ...p } } }))

  async function salvar() {
    setSalvando(true)
    try {
      const r = await rpc<TConfig>('salvar_config', { p_cfg: c })
      original.current = JSON.stringify(r)
      setC(r)
      await recarregarBase()
      recarregarContadores()
      toast('Configurações salvas')
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setSalvando(false)
    }
  }

  const lim = 100 - c.cashback_min_pago_pct
  const ex = { compra: 500, proxima: 300 }
  const gera = Math.round(ex.compra * c.cashback_pct) / 100
  const usa = Math.min(gera, Math.floor(ex.proxima * lim) / 100)

  return (
    <div className="pagina pagina-estreita com-rodape-fixo">
      <Cabecalho titulo="Configurações" sub="Regras do cashback, lembretes, guelta e textos das mensagens" voltar={() => history.back()} />

      <Card titulo="Cashback">
        <Alternar ligado={c.cashback_ativo} onChange={(v) => up({ cashback_ativo: v })} rotulo="Gerar cashback nas vendas"
          sub={c.cashback_ativo ? 'Cada venda com cliente gera um cupom' : 'Desligado: vendas novas não geram cupom (os já emitidos continuam valendo)'} />
        <div className="grade-2">
          <Campo rotulo="Cashback por compra" dica="% do valor pago que volta (compra que usa cashback não gera)">
            <Numero valor={c.cashback_pct} onChange={(n) => up({ cashback_pct: n })} sufixo="%" passo={0.5} />
          </Campo>
          <Campo rotulo="Cliente paga no mínimo" dica={`O cashback cobre até ${lim.toLocaleString('pt-BR')}%`}>
            <Numero valor={c.cashback_min_pago_pct} onChange={(n) => up({ cashback_min_pago_pct: n })} sufixo="%" />
          </Campo>
        </div>
        <Campo rotulo="Validade do cupom" dica={c.cashback_validade_dias === 0 ? 'Não vence' : `Cupom gerado hoje vale até ${somarDias(hojeSP(), c.cashback_validade_dias).split('-').reverse().join('/')}`}>
          <Numero valor={c.cashback_validade_dias} onChange={(n) => up({ cashback_validade_dias: n })} sufixo="dias" max={3650} />
        </Campo>
        <p className="muted mini">
          Exemplo: compra de {dinheiro(ex.compra)} gera {dinheiro(gera)}. Na próxima compra de {dinheiro(ex.proxima)}, abate {dinheiro(usa)} e o cliente paga {dinheiro(ex.proxima - usa)}.
          {usa < gera && ` Sobram ${dinheiro(gera - usa)} num cupom novo.`} Use 0 em validade para o cupom nunca vencer.
        </p>
        <p className="muted mini">
          <b>Acúmulo:</b> se o cliente não quiser usar o cashback, ele continua acumulando. A cada compra nova, o cashback novo soma ao saldo
          e a validade de todo o saldo é renovada{c.cashback_validade_dias ? ` por mais ${c.cashback_validade_dias} dias` : ''}.
        </p>
      </Card>

      <Card titulo="Lembretes pós-venda">
        <p className="muted mini">Quantos dias depois da compra cada mensagem aparece em Lembretes.</p>
        {TIPOS_LEMB.map((t) => (
          <div key={t} className="cfg-lemb">
            <Alternar ligado={c.lembretes[t].ativo} onChange={(v) => upLemb(t, { ativo: v })} rotulo={INFO_LEMBRETE[t].rotulo} sub={INFO_LEMBRETE[t].objetivo} />
            <div className={cx('cfg-dias', !c.lembretes[t].ativo && 'desativado')}>
              <Numero valor={c.lembretes[t].dias} onChange={(n) => upLemb(t, { dias: n })} sufixo="dias" min={1} max={365} />
            </div>
          </div>
        ))}
        <div className="grade-2">
          <Campo rotulo="Mostrar atrasados por" dica="Depois disso o lembrete some">
            <Numero valor={c.lembretes_atraso_max} onChange={(n) => up({ lembretes_atraso_max: n })} sufixo="dias" min={1} max={60} />
          </Campo>
          <Campo rotulo="Avisar aniversário" dica="Dias antes, em “Chegando”">
            <Numero valor={c.aniversario_antecedencia} onChange={(n) => up({ aniversario_antecedencia: n })} sufixo="dias" max={60} />
          </Campo>
        </div>
      </Card>

      <Card titulo="Guelta dos vendedores">
        <div className="grade-2">
          <Campo rotulo="Percentual" dica="Sobre o valor da venda">
            <Numero valor={c.delta_pct} onChange={(n) => up({ delta_pct: n })} sufixo="%" passo={0.1} />
          </Campo>
          <Campo rotulo="Apagar fotos após" dica="Depois do pagamento (0 = na hora)">
            <Numero valor={c.delta_fotos_dias} onChange={(n) => up({ delta_fotos_dias: n })} sufixo="dias" max={3650} />
          </Campo>
          <Campo rotulo="Prazo para solicitar" dica="Conta do 1º lançamento acumulado; o vendedor é avisado">
            <Numero valor={c.delta_prazo_dias ?? 21} onChange={(n) => up({ delta_prazo_dias: n })} sufixo="dias" max={365} />
          </Campo>
        </div>
        <Campo rotulo="Formas de pagamento que dão guelta" dica="Vendas com desconto ou cashback nunca entram">
          <Chips multi opcoes={FORMAS_PAGAMENTO.map((f) => ({ v: f, r: f }))} valor={c.delta_formas}
            onChange={(f) => up({ delta_formas: c.delta_formas.includes(f) ? c.delta_formas.filter((x) => x !== f) : [...c.delta_formas, f] })} />
        </Campo>
      </Card>

      <Card titulo="Textos das mensagens">
        <p className="muted mini">Escreva do jeito da loja. Os campos entre chaves são trocados na hora do envio (nome do cliente, vendedor, cupom…). A saudação muda sozinha: bom dia, boa tarde ou boa noite.</p>
        <div className="lista-simples">
          {ORDEM_MSG.map((t) => (
            <EditorMsg key={t} tipo={t} aberto={msgAberta === t} alternar={() => setMsgAberta(msgAberta === t ? null : t)}
              cfg={c} valor={c.mensagens[t] || ''} onChange={(v) => setC((x) => ({ ...x, mensagens: { ...x.mensagens, [t]: v } }))} />
          ))}
        </div>
      </Card>

      <div className="rodape-fixo">
        <Botao variante="primario" bloco tam="g" carregando={salvando} disabled={!mudou} onClick={salvar}>{mudou ? 'Salvar configurações' : 'Tudo salvo'}</Botao>
      </div>
    </div>
  )
}

function EditorMsg({ tipo, aberto, alternar, cfg, valor, onChange }: {
  tipo: TipoMensagem; aberto: boolean; alternar: () => void; cfg: TConfig; valor: string; onChange: (v: string) => void
}) {
  const { usuario } = useApp()
  const ref = useRef<HTMLTextAreaElement>(null)
  const texto = valor || MENSAGENS_PADRAO[tipo]
  const personalizada = !!valor.trim() && valor.trim() !== MENSAGENS_PADRAO[tipo]
  const exemplo = useMemo(() => montarMensagem({ ...cfg, mensagens: { [tipo]: texto } }, tipo, {
    nome: 'Rafael', assinatura: assinatura(usuario?.papel === 'admin' ? 'Gabriel' : usuario?.nome), produtos: 'camisa social e calça de alfaiataria',
    valor: dinheiro(50), cupom: 'MW7K2QX', validade: textoValidade(cfg.cashback_validade_dias ? somarDias(hojeSP(), cfg.cashback_validade_dias) : null),
    idade: '32 anos',
  }), [cfg, tipo, texto, usuario])

  function inserir(campo: string) {
    const el = ref.current
    const t = `{${campo}}`
    if (!el) return onChange(texto + t)
    const ini = el.selectionStart ?? texto.length
    const fim = el.selectionEnd ?? texto.length
    onChange(texto.slice(0, ini) + t + texto.slice(fim))
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(ini + t.length, ini + t.length)
    })
  }

  return (
    <div className={cx('cfg-msg', aberto && 'on')}>
      <button type="button" className="cfg-msg-cab" onClick={alternar}>
        <span>{ROTULO_MSG[tipo]}</span>
        <span className="muted mini">{personalizada ? 'Personalizada' : 'Padrão'}</span>
      </button>
      {aberto && (
        <div className="cfg-msg-corpo">
          <textarea ref={ref} className="msg-editor" rows={9} value={texto} onChange={(e) => onChange(e.target.value)} maxLength={2000} />
          <div className="campos-msg">
            {CAMPOS_MSG[tipo].map((k) => (
              <button key={k} type="button" className="chip chip-p" title={DESCRICAO_CAMPO[k]} onClick={() => inserir(k)}>{`{${k}}`}</button>
            ))}
          </div>
          <p className="muted mini">{CAMPOS_MSG[tipo].map((k) => `{${k}}: ${DESCRICAO_CAMPO[k]}`).join(' · ')}</p>
          <span className="campo-rot">Como o cliente recebe (exemplo)</span>
          <PreviaMsg texto={exemplo} />
          {personalizada && <Botao tam="p" variante="fantasma" icone="desfazer" onClick={() => onChange('')}>Voltar ao texto padrão</Botao>}
        </div>
      )}
    </div>
  )
}

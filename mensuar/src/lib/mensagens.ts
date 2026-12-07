// Mensagens de WhatsApp dos lembretes, aniversários e cashback.
// O administrador pode reescrever cada uma em Configurações; aqui ficam os textos padrão.
import { dataBR, dinheiro, primeiroNome } from './format'
import type { Config, TipoMensagem } from './types'

export const LOJA = 'Mens Wear'

export const ROTULO_MSG: Record<TipoMensagem, string> = {
  cupom: 'Cupom de cashback (logo após a compra)',
  agradecimento: 'Agradecimento pela compra',
  oferta: 'Oferta de peças',
  chopp: 'Convite para um chopp',
  cashback: 'Lembrete do cashback',
  aniversario: 'Aniversário (no dia)',
  aniversario_atrasado: 'Aniversário (dias depois)',
}

export const MENSAGENS_PADRAO: Record<TipoMensagem, string> = {
  cupom:
    '{saudacao}, {nome}! Aqui é {assinatura}.\n\n' +
    'Muito obrigado pela sua compra! Como cliente Mens Wear, você ganhou {valor} de cashback para usar na sua próxima compra aqui na loja. 🎁\n\n' +
    'Código do cupom: *{cupom}*\n{validade}\n\n' +
    'Como funciona: é só apresentar esse código no caixa. O cashback paga até {limite} do valor das peças e o restante você acerta normalmente. Se preferir, dá para ir juntando com os próximos cashbacks.\n\n' +
    'Qualquer dúvida, estou por aqui!',
  agradecimento:
    '{saudacao}, {nome}! Tudo bem? Aqui é {assinatura}.\n\n' +
    'Passando para agradecer pela sua compra com a gente. Espero que esteja curtindo as peças novas!\n\n' +
    'Se precisar de qualquer coisa — um ajuste, uma troca ou uma dica de combinação — é só me chamar aqui. Um abraço!',
  oferta:
    '{saudacao}, {nome}! Aqui é {assinatura}, tudo certo?\n\n' +
    'Lembrei de você porque chegaram umas peças novas que combinam muito com o que você levou da última vez ({produtos}). ' +
    'Quer que eu te mande algumas fotos? Se preferir, já separo aqui para você provar quando passar na loja.',
  chopp:
    '{saudacao}, {nome}! Aqui é {assinatura}. 🍻\n\n' +
    'Faz um tempinho que você passou por aqui e a gente queria te fazer um convite: vem tomar um chopp com a gente na loja! ' +
    'Sem compromisso nenhum — é para trocar uma ideia e te mostrar as novidades que chegaram.\n\n' +
    'Qual dia fica bom para você?',
  cashback:
    '{saudacao}, {nome}! Aqui é {assinatura}.\n\n' +
    'Passando para te lembrar que você tem {valor} de cashback esperando por você aqui na loja! 🎁\n\n' +
    'Código do cupom: *{cupom}*\n{validade}\n\n' +
    'É só apresentar o código na próxima compra: o cashback paga até {limite} do valor das peças. Bora escolher alguma coisa nova?',
  aniversario:
    '{saudacao}, {nome}! Aqui é {assinatura}. 🎉\n\n' +
    'Hoje é o seu dia e a gente não podia deixar passar: feliz aniversário! Que seja um ano incrível, com muita saúde, conquistas e estilo.\n\n' +
    'Preparamos uma condição especial de aniversário para você aqui na loja. Passa aqui para a gente comemorar junto — ou me chama que eu te conto os detalhes!',
  aniversario_atrasado:
    '{saudacao}, {nome}! Aqui é {assinatura}. 🎉\n\n' +
    'Passando para te desejar um feliz aniversário, mesmo que com uns dias de atraso! Que seja um ano incrível, com muita saúde, conquistas e estilo.\n\n' +
    'Preparamos uma condição especial de aniversário para você aqui na loja. Passa aqui para a gente comemorar junto — ou me chama que eu te conto os detalhes!',
}

/** Campos que cada mensagem pode usar (mostrados em Configurações). */
export const CAMPOS_MSG: Record<TipoMensagem, string[]> = {
  cupom: ['saudacao', 'nome', 'assinatura', 'valor', 'cupom', 'validade', 'limite', 'pct'],
  agradecimento: ['saudacao', 'nome', 'assinatura', 'produtos'],
  oferta: ['saudacao', 'nome', 'assinatura', 'produtos'],
  chopp: ['saudacao', 'nome', 'assinatura', 'produtos'],
  cashback: ['saudacao', 'nome', 'assinatura', 'valor', 'cupom', 'validade', 'limite'],
  aniversario: ['saudacao', 'nome', 'assinatura', 'idade'],
  aniversario_atrasado: ['saudacao', 'nome', 'assinatura', 'idade'],
}

export const DESCRICAO_CAMPO: Record<string, string> = {
  saudacao: 'Bom dia / Boa tarde / Boa noite (pela hora do envio)',
  nome: 'Primeiro nome do cliente',
  assinatura: 'Ex.: “Gabriel, da Mens Wear”',
  produtos: 'Peças da compra (ex.: camisa social e gravata)',
  valor: 'Valor do cashback (ex.: R$ 50,00)',
  cupom: 'Código do cupom',
  validade: 'Ex.: “Válido até 07/03/2027.” (vazio se não vence)',
  limite: 'Quanto da compra o cashback pode pagar (ex.: 37%)',
  pct: 'Percentual do cashback (ex.: 10%)',
  idade: 'Idade que o cliente faz (vazio se o ano não foi informado)',
}

/** Bom dia / Boa tarde / Boa noite no horário de São Paulo. */
export function saudacao(agora = new Date()) {
  const h = +new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }).format(agora)
  if (h >= 5 && h < 12) return 'Bom dia'
  if (h >= 12 && h < 18) return 'Boa tarde'
  return 'Boa noite'
}

/** "Gabriel, da Mens Wear" — ou "a equipe da Mens Wear" quando não há vendedor. */
export function assinatura(vendedor: string | null | undefined) {
  const n = primeiroNome(vendedor)
  if (!n || /^loja$/i.test(n)) return `a equipe da ${LOJA}`
  return `${n}, da ${LOJA}`
}

/** "camisa social, calça e gravata" */
export function listaProdutos(produtos: string[]) {
  const unicos = [...new Set(produtos.map((p) => p.trim()).filter(Boolean))].map((p) => p.charAt(0).toLowerCase() + p.slice(1))
  if (unicos.length <= 1) return unicos[0] || 'as peças'
  return unicos.slice(0, -1).join(', ') + ' e ' + unicos[unicos.length - 1]
}

export function textoValidade(expira: string | null | undefined) {
  return expira ? `Válido até ${dataBR(expira)}.` : ''
}

export function limiteCashback(cfg: Config) {
  const v = Math.max(0, 100 - Number(cfg.cashback_min_pago_pct || 0))
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
}

export function montarMensagem(cfg: Config, tipo: TipoMensagem, campos: Record<string, string | number | null | undefined>) {
  const modelo = cfg.mensagens?.[tipo]?.trim() || MENSAGENS_PADRAO[tipo]
  const valores: Record<string, string> = {
    saudacao: saudacao(),
    limite: limiteCashback(cfg),
    pct: `${Number(cfg.cashback_pct).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`,
  }
  Object.entries(campos).forEach(([k, v]) => (valores[k] = v === null || v === undefined ? '' : String(v)))
  return modelo
    .replace(/\{(\w+)\}/g, (m, k: string) => (k in valores ? valores[k] : m))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Atalhos com os campos já preenchidos. */
export function msgCupom(cfg: Config, p: { cliente: string; vendedor: string | null; codigo: string; valor: number; expira: string | null }) {
  return montarMensagem(cfg, 'cupom', {
    nome: primeiroNome(p.cliente), assinatura: assinatura(p.vendedor), valor: dinheiro(p.valor), cupom: p.codigo, validade: textoValidade(p.expira),
  })
}

export function msgCashbackLembrete(cfg: Config, p: { cliente: string; vendedor: string | null; codigos: string[]; valor: number; expira: string | null }) {
  return montarMensagem(cfg, 'cashback', {
    nome: primeiroNome(p.cliente), assinatura: assinatura(p.vendedor), valor: dinheiro(p.valor),
    cupom: p.codigos.join(' e '), validade: textoValidade(p.expira),
  })
}

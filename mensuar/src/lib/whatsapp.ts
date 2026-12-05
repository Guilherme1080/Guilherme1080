import { dataBR, primeiroNome } from './format'
import type { Ajuste } from './types'

export function linkWhatsApp(fone: string | null | undefined, texto?: string) {
  let d = (fone || '').replace(/\D/g, '')
  if (!d) return null
  if (d.length === 10 || d.length === 11) d = '55' + d
  return `https://wa.me/${d}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`
}

export function msgAjustePronto(a: Ajuste) {
  const nome = primeiroNome(a.cliente_nome)
  const peca = (a.peca || 'peça').toLowerCase()
  const data = a.venda_data ? ` (compra do dia ${dataBR(a.venda_data)})` : ''
  const servicos = a.servicos?.length ? ` com os ajustes (${a.servicos.join(', ').toLowerCase()})` : ''
  return (
    `Olá, ${nome}! Tudo bem? Aqui é da Mens Wear.\n\n` +
    `Passando para avisar que o seu ${peca}${data} já está pronto${servicos}. ✂️\n\n` +
    `Você já pode vir retirar e provar aqui na loja. Qualquer dúvida, é só chamar por aqui!`
  )
}

export function msgObrigado(nomeCliente: string, vendedor: string) {
  return (
    `Olá, ${primeiroNome(nomeCliente)}! Aqui é ${primeiroNome(vendedor)}, da Mens Wear.\n\n` +
    `Muito obrigado pela sua compra! Salve este número para receber em primeira mão as novidades e condições especiais para clientes Mens Wear.`
  )
}

export function msgContato(nomeCliente: string, vendedor: string) {
  return `Olá, ${primeiroNome(nomeCliente)}! Tudo bem? Aqui é ${primeiroNome(vendedor)}, da Mens Wear. `
}

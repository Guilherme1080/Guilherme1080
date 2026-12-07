import type { Painel } from './types'

// Formatação e cálculos (datas sempre no fuso de São Paulo).

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const brl0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

export const dinheiro = (v: number | null | undefined) => brl.format(Number(v) || 0)
export const dinheiroCurto = (v: number | null | undefined) => {
  const n = Number(v) || 0
  if (Math.abs(n) >= 100000) return 'R$ ' + (n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' mil'
  return brl0.format(n)
}
export const pct = (v: number) => `${Math.round(v * 100)}%`
export const numero = (v: number, casas = 1) =>
  (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: casas, minimumFractionDigits: 0 })

/** Converte "1.234,56", "1234.56", "190" ou "R$ 190,00" em número. Retorna null se inválido. */
export function lerDinheiro(txt: string | number | null | undefined): number | null {
  if (txt === null || txt === undefined) return null
  if (typeof txt === 'number') return Number.isFinite(txt) ? txt : null
  let s = txt.replace(/R\$/gi, '').replace(/\s/g, '').trim()
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  const n = Math.round(parseFloat(s) * 100) / 100
  return Number.isFinite(n) ? n : null
}

export function hojeSP(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

function toUTC(d: string) {
  const [y, m, day] = d.slice(0, 10).split('-').map(Number)
  return Date.UTC(y, m - 1, day)
}
export function somarDias(d: string, n: number) {
  if (!d) return ''
  const t = new Date(toUTC(d) + n * 86400000)
  return Number.isNaN(t.getTime()) ? '' : t.toISOString().slice(0, 10)
}
export function diffDias(a: string, b: string) {
  return Math.round((toUTC(a) - toUTC(b)) / 86400000)
}
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const SEMANA_LONGA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

export function diaSemana(d: string, longo = false) {
  if (!d) return ''
  const w = new Date(toUTC(d)).getUTCDay()
  return longo ? SEMANA_LONGA[w] : SEMANA[w]
}
export function dataBR(d: string | null | undefined, comAno = true) {
  if (!d) return '—'
  const [y, m, day] = d.slice(0, 10).split('-')
  return comAno ? `${day}/${m}/${y}` : `${day}/${m}`
}
export function dataCurta(d: string) {
  if (!d) return '—'
  return `${diaSemana(d)} ${dataBR(d, false)}`
}
export function horaBR(ts: string | null | undefined) {
  if (!ts) return ''
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(ts))
}
export function dataHoraBR(ts: string | null | undefined) {
  if (!ts) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(ts))
}
/** "hoje", "amanhã", "em 3 dias", "ontem", "há 2 dias" */
export function relativo(d: string, hoje: string) {
  const n = diffDias(d, hoje)
  if (n === 0) return 'hoje'
  if (n === 1) return 'amanhã'
  if (n === -1) return 'ontem'
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`
}
export function mesNome(ano: number, mes: number) {
  return `${MESES[mes - 1]} ${ano}`
}
export function primeiroNome(nome: string | null | undefined) {
  return (nome || '').trim().split(/\s+/)[0] || ''
}

export function foneBR(f: string | null | undefined) {
  if (!f) return ''
  let d = f.replace(/\D/g, '')
  if (d.startsWith('55') && d.length >= 12) d = d.slice(2)
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return f
}
/** Máscara enquanto digita: (11) 98765-4321 */
export function mascaraFone(v: string) {
  let d = v.replace(/\D/g, '')
  if (d.startsWith('55') && d.length > 11) d = d.slice(2)
  d = d.slice(0, 11)
  if (d.length <= 2) return d.length ? `(${d}` : ''
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}
export function foneValido(v: string) {
  const d = v.replace(/\D/g, '')
  const n = d.startsWith('55') && d.length > 11 ? d.slice(2) : d
  return n.length === 10 || n.length === 11
}

/** Cálculos de meta de um mês. */
export function calcularMeta(p: {
  meta: number
  vendidoMes: number
  vendidoAntesHoje: number
  vendidoHoje: number
  periodo: Painel['periodo']
}) {
  const { meta, vendidoMes, vendidoAntesHoje, vendidoHoje, periodo } = p
  const { hoje, inicio, fim, dias_mes, dias_restantes } = periodo
  const mesAtual = hoje >= inicio && hoje <= fim
  const mesPassado = hoje > fim
  const falta = Math.max(meta - vendidoMes, 0)
  const progresso = meta > 0 ? vendidoMes / meta : 0
  // Quanto precisa vender por dia (calculado com o que foi vendido até ontem, para não "andar" durante o dia)
  const metaDia = meta > 0 && dias_restantes > 0 ? Math.max(meta - (mesAtual ? vendidoAntesHoje : vendidoMes), 0) / dias_restantes : 0
  const faltaHoje = mesAtual ? Math.max(metaDia - vendidoHoje, 0) : 0
  const diasDecorridos = mesAtual ? diffDias(hoje, inicio) + 1 : mesPassado ? dias_mes : 0
  const esperadoAteHoje = meta > 0 ? (meta * diasDecorridos) / dias_mes : 0
  const projecao = diasDecorridos > 0 ? (vendidoMes / diasDecorridos) * dias_mes : 0
  let status: 'batida' | 'ritmo' | 'abaixo' | 'sem-meta' = 'sem-meta'
  if (meta > 0) status = vendidoMes >= meta ? 'batida' : vendidoMes >= esperadoAteHoje * 0.98 ? 'ritmo' : 'abaixo'
  return { falta, progresso, metaDia, faltaHoje, diasDecorridos, esperadoAteHoje, projecao, status, mesAtual, mesPassado }
}

// ---------------------------------------------------------------- Aniversário
function bissexto(a: number) {
  return a % 4 === 0 && (a % 100 !== 0 || a % 400 === 0)
}
/** Data do aniversário em um ano (29/02 vira 28/02 em ano não bissexto). */
export function aniversarioNoAno(dia: number, mes: number, ano: number) {
  const d = mes === 2 && dia === 29 && !bissexto(ano) ? 28 : dia
  return `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}
/** Próximo aniversário a partir de hoje (hoje conta) e quantos dias faltam. */
export function proximoAniversario(dia: number | null | undefined, mes: number | null | undefined, hoje: string) {
  if (!dia || !mes) return null
  const ano = +hoje.slice(0, 4)
  let data = aniversarioNoAno(dia, mes, ano)
  if (data < hoje) data = aniversarioNoAno(dia, mes, ano + 1)
  return { data, dias: diffDias(data, hoje) }
}
export function textoNascimento(dia: number | null | undefined, mes: number | null | undefined, ano?: number | null) {
  if (!dia || !mes) return ''
  const dm = `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`
  return ano ? `${dm}/${ano}` : dm
}
/** Máscara enquanto digita: 15/03 ou 15/03/1990 */
export function mascaraNascimento(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 8)
  if (d.length <= 2) return d
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`
}
/** Lê "15/03" ou "15/03/1990". Vazio = null. Inválido = 'erro'. */
export function lerNascimento(v: string, hoje = hojeSP()): { nasc_dia: number; nasc_mes: number; nasc_ano: number | null } | null | 'erro' {
  const d = v.replace(/\D/g, '')
  if (!d) return null
  if (d.length !== 4 && d.length !== 8) return 'erro'
  const dia = +d.slice(0, 2)
  const mes = +d.slice(2, 4)
  const ano = d.length === 8 ? +d.slice(4) : null
  if (mes < 1 || mes > 12 || dia < 1) return 'erro'
  const maxDia = new Date(Date.UTC(ano ?? 2000, mes, 0)).getUTCDate()
  if (dia > maxDia) return 'erro'
  if (ano !== null && (ano < 1900 || `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}` > hoje)) return 'erro'
  return { nasc_dia: dia, nasc_mes: mes, nasc_ano: ano }
}
/** "hoje", "amanhã", "em 5 dias" para aniversários */
export function quandoAniversario(dias: number) {
  if (dias === 0) return 'hoje'
  if (dias === 1) return 'amanhã'
  if (dias < 0) return dias === -1 ? 'ontem' : `há ${-dias} dias`
  return `em ${dias} dias`
}

export const FORMAS_PAGAMENTO = ['Pix', 'Dinheiro', 'Débito', 'Crédito à vista', 'Crédito parcelado', 'Pagamento misto']

export const SERVICOS_AJUSTE = [
  'Barra da calça',
  'Cós da calça',
  'Cintura da calça',
  'Punho / manga do paletó',
  'Cintura do paletó',
  'Comprimento do paletó',
  'Ombro do paletó',
  'Manga da camisa',
  'Pences da camisa',
]

export const PECAS_AJUSTE = ['Terno', 'Calça', 'Paletó / Blazer', 'Camisa', 'Conjunto', 'Outra peça']

// Grade de tamanhos da loja
export const TAM_CAMISA = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G10']
export const TAM_SAPATO = ['37', '38', '39', '40', '41', '42', '43']
export const TAM_NUMERO = ['36', '38', '40', '42', '44', '46', '48', '50', '52', '54', '56', '58', '60']
export const TAMANHOS = [...TAM_CAMISA, ...TAM_NUMERO]

/** Tamanhos sugeridos para a peça, pela categoria/nome do produto. */
export function gradeDoProduto(categoria?: string | null, nome?: string | null): string[] {
  const t = `${categoria || ''} ${nome || ''}`.toLowerCase()
  if (/cal[çc]ad|sapat|t[eê]nis|bota|mocassim|loafer|chinelo/.test(t)) return TAM_SAPATO
  if (/alfaiat|terno|cal[çc]a|palet|blazer|bermuda|short/.test(t)) return TAM_NUMERO
  if (/acess[oó]rio|gravata|cinto|meia|perfume/.test(t)) return []
  return TAM_CAMISA
}

export const MOTIVOS_TROCA = ['Tamanho', 'Cor / modelo', 'Defeito', 'Presente', 'Não gostou', 'Outro']
export const FORMAS_DIF_PAGA = ['Pix', 'Dinheiro', 'Débito', 'Crédito à vista', 'Crédito parcelado', 'Sem cobrança (cortesia)']
export const FORMAS_DIF_DEVOLVIDA = ['Vale-troca (crédito na loja)', 'Pix', 'Dinheiro', 'Estorno no cartão', 'Sem devolução']

export const STATUS_AJUSTE: Record<string, { rotulo: string; cor: string }> = {
  aguardando: { rotulo: 'Aguardando envio', cor: 'neutro' },
  alfaiate: { rotulo: 'No alfaiate', cor: 'info' },
  pronto: { rotulo: 'Pronto', cor: 'ok' },
  entregue: { rotulo: 'Entregue', cor: 'muted' },
  cancelado: { rotulo: 'Cancelado', cor: 'perigo' },
}

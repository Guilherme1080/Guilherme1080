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

export const TAMANHOS = ['PP', 'P', 'M', 'G', 'GG', 'XG', '38', '40', '42', '44', '46', '48', '50', '52', '54', '56']

export const STATUS_AJUSTE: Record<string, { rotulo: string; cor: string }> = {
  aguardando: { rotulo: 'Aguardando envio', cor: 'neutro' },
  alfaiate: { rotulo: 'No alfaiate', cor: 'info' },
  pronto: { rotulo: 'Pronto', cor: 'ok' },
  entregue: { rotulo: 'Entregue', cor: 'muted' },
  cancelado: { rotulo: 'Cancelado', cor: 'perigo' },
}

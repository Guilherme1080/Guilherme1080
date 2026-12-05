export type Papel = 'admin' | 'vendedor'

export interface Usuario {
  id: string
  nome: string
  usuario: string
  papel: Papel
  vende: boolean
  ativo: boolean
  trocar_senha: boolean
}

export interface Vendedor {
  id: string
  nome: string
  ativo: boolean
}

export interface Produto {
  id: string
  nome: string
  categoria: string
  ajustavel: boolean
  ativo: boolean
  ordem: number
}

export interface Cliente {
  id: string
  nome: string
  whatsapp: string | null
  vendedor_id: string | null
  vendedor_nome?: string | null
  tam_camisa: string | null
  tam_calca: string | null
  tam_paleto: string | null
  observacoes: string | null
  criado_em: string
  qtd_compras?: number
  total_compras?: number
  ultima_compra?: string | null
  ajustes_abertos?: number
}

export interface ItemVenda {
  produto_nome: string
  tamanho: string | null
  quantidade: number
  valor_unit: number
}

export interface Venda {
  id: string
  numero: number
  data: string
  criado_em: string
  subtotal: number
  desconto: number
  total: number
  forma_pagamento: string
  parcelas: number | null
  observacoes: string | null
  cancelada: boolean
  motivo_cancelamento: string | null
  vendedor_id: string
  vendedor_nome: string
  cliente_id: string | null
  cliente_nome: string | null
  cliente_whatsapp: string | null
  itens: ItemVenda[]
  ajustes: number
}

export type StatusAjuste = 'aguardando' | 'alfaiate' | 'pronto' | 'entregue' | 'cancelado'

export interface Ajuste {
  id: string
  numero: number
  venda_id: string | null
  venda_numero: number | null
  venda_data: string | null
  cliente_id: string
  cliente_nome: string
  cliente_whatsapp: string | null
  vendedor_id: string | null
  vendedor_nome: string | null
  peca: string
  servicos: string[]
  descricao: string | null
  data_cliente: string
  data_alfaiate: string
  status: StatusAjuste
  enviado_em: string | null
  pronto_em: string | null
  avisado_em: string | null
  entregue_em: string | null
  criado_em: string
}

export interface VendedorStats {
  id: string
  nome: string
  ativo: boolean
  meta: number
  vendido_mes: number
  vendido_antes_hoje: number
  qtd_mes: number
  vendido_hoje: number
  qtd_hoje: number
  vendido_semana: number
  qtd_semana: number
  pecas_mes: number
}

export interface Painel {
  periodo: {
    ano: number
    mes: number
    inicio: string
    fim: string
    hoje: string
    dias_mes: number
    dias_restantes: number
    semana_inicio: string
  }
  usuario: Usuario
  loja: {
    meta: number
    meta_definida: boolean
    vendido_mes: number
    vendido_antes_hoje: number
    qtd_mes: number
    vendido_hoje: number
    qtd_hoje: number
    vendido_semana: number
    pecas_mes: number
  }
  vendedores: VendedorStats[]
  por_dia: { dia: string; total: number; qtd: number }[]
  produtos: { nome: string; qtd: number; total: number }[]
  pagamentos: { forma: string; qtd: number; total: number }[]
  ajustes: Ajuste[]
  ultimas_vendas: {
    id: string
    numero: number
    data: string
    criado_em: string
    total: number
    forma_pagamento: string
    vendedor_nome: string
    cliente_nome: string | null
    resumo: string | null
  }[]
  clientes_novos_mes: number
}

export interface DadosBase {
  usuario: Usuario
  hoje: string
  vendedores: Vendedor[]
  produtos: Produto[]
}

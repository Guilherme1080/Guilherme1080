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
  preco: number | null
  preco_minimo: number | null
  promo_leve: number | null
  promo_pague: number | null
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
  tam_sapato: string | null
  observacoes: string | null
  criado_em: string
  nasc_dia: number | null
  nasc_mes: number | null
  nasc_ano: number | null
  cashback?: number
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
  brinde?: boolean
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
  cashback_usado: number
  cupons_usados: { codigo: string; valor: number; abatido: number | null }[]
  cupons_gerados: Cupom[]
  delta_elegivel: boolean
  abaixo_tabela?: boolean
  troca_numero?: number | null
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
  config: Config
}

// ---------------------------------------------------------------- Fidelidade (v2)
export type TipoLembrete = 'agradecimento' | 'oferta' | 'chopp' | 'cashback'
export type TipoMensagem = TipoLembrete | 'cupom' | 'aniversario' | 'aniversario_atrasado'

export interface Config {
  cashback_ativo: boolean
  cashback_pct: number
  cashback_min_pago_pct: number
  cashback_validade_dias: number
  delta_pct: number
  delta_formas: string[]
  delta_fotos_dias: number
  delta_prazo_dias?: number
  lembretes: Record<TipoLembrete, { ativo: boolean; dias: number }>
  lembretes_atraso_max: number
  aniversario_antecedencia: number
  mensagens: Partial<Record<TipoMensagem, string>>
}

export interface Cupom {
  id: string
  codigo: string
  cliente_id: string
  valor: number
  origem: 'venda' | 'saldo' | 'estorno'
  pct: number | null
  base: number | null
  status: 'ativo' | 'usado' | 'cancelado'
  situacao: 'ativo' | 'usado' | 'cancelado' | 'expirado'
  expira_em: string | null
  criado_em: string
  enviado_em: string | null
  usado_em: string | null
  valor_abatido: number | null
  cancelado_em: string | null
  motivo: string | null
  venda_origem_id: string | null
  venda_origem_numero: number | null
  venda_origem_data: string | null
  venda_uso_id: string | null
  venda_uso_numero: number | null
  cliente_nome?: string
  cliente_whatsapp?: string | null
  vendedor_nome?: string | null
}

export interface CashbackCliente {
  valor: number
  qtd: number
  codigos: string[]
  expira_em: string | null
}

export interface CupomConsulta extends Cupom {
  cliente: Cliente & { vendedor_nome: string | null }
  cliente_cashback: CashbackCliente
}

export interface Lembrete {
  tipo: TipoLembrete
  dias: number
  venda_id: string
  venda_numero: number
  venda_data: string
  devido: string
  total: number
  cliente_id: string
  cliente_nome: string
  cliente_whatsapp: string
  vendedor_id: string
  vendedor_nome: string
  feito: 'enviado' | 'pulado' | null
  feito_em: string | null
  produtos: string[]
  cashback: CashbackCliente | null
}

export interface Aniversario {
  cliente_id: string
  nome: string
  whatsapp: string | null
  nasc_dia: number
  nasc_mes: number
  nasc_ano: number | null
  data: string
  idade: number | null
  vendedor_id: string | null
  vendedor_nome: string | null
  feito: 'enviado' | 'pulado' | null
  feito_em: string | null
  cashback: number
  ultima_compra: string | null
  total_compras: number
}

export interface Contadores {
  lembretes: number
  aniversarios: number
  delta_pedidos: number
  delta_saldo: number
  delta_prazo?: number | null
  delta_vencendo?: number
}

export interface DeltaLanc {
  id: string
  numero: number
  vendedor_id: string
  venda_id: string | null
  venda_numero: number | null
  venda_criada_em: string | null
  forma_pagamento: string | null
  data_venda: string
  cliente_nome: string | null
  valor_venda: number
  pct: number
  valor_delta: number
  obs: string | null
  status: 'acumulando' | 'solicitado' | 'pago' | 'recusado'
  solicitacao_id: string | null
  motivo_recusa: string | null
  criado_em: string
  fotos_apagadas_em: string | null
  fotos_apagar_em?: string | null
  arquivos: { tipo: 'comprovante' | 'boleta'; mime: string; tamanho: number }[]
}

export interface DeltaSol {
  id: string
  numero: number
  vendedor_id: string
  vendedor_nome: string
  status: 'pendente' | 'pago' | 'recusado' | 'cancelado'
  valor_solicitado: number
  valor_pago: number | null
  qtd: number
  periodo_de: string | null
  periodo_ate: string | null
  obs_vendedor: string | null
  obs_admin: string | null
  criado_em: string
  decidido_em: string | null
  decidido_por_nome: string | null
  lancamentos: DeltaLanc[] | null
}

export interface DeltaPainel {
  vendedor: { id: string; nome: string; vende: boolean }
  pct: number
  formas: string[]
  saldo: { valor: number; vendas: number; qtd: number; desde: string | null; ate: string | null }
  lancamentos: DeltaLanc[]
  recusados: DeltaLanc[]
  pendente: DeltaSol | null
  historico: DeltaSol[]
  pago_ano: number
  prazo?: { desde: string; limite: string; dias: number; prazo_dias: number } | null
  janela_dias?: number
  fotos_dias?: number
  elegiveis: { id: string; numero: number; data: string; criado_em: string; total: number; forma_pagamento: string; cliente_nome: string | null; resumo: string | null }[]
}

export interface DeltaAdmin {
  pct: number
  formas: string[]
  vendedores: { id: string; nome: string; ativo: boolean; acumulado: number; qtd: number; pendente: DeltaSol | null; pago_mes: number; pago_ano: number }[]
  pendentes: DeltaSol[]
  historico: DeltaSol[]
}

export interface ItemTroca {
  tipo: 'entrou' | 'saiu'
  produto_nome: string
  tamanho: string | null
  quantidade: number
  valor_unit: number
}

export interface Troca {
  id: string
  numero: number
  data: string
  criado_em: string
  vendedor_id: string
  vendedor_nome: string
  cliente_id: string | null
  cliente_nome: string | null
  cliente_whatsapp: string | null
  venda_id: string | null
  venda_numero: number | null
  venda_diferenca_id?: string | null
  venda_diferenca_numero?: number | null
  motivo: string | null
  valor_entrou: number
  valor_saiu: number
  diferenca: number
  forma: string | null
  parcelas: number | null
  observacoes: string | null
  cancelada: boolean
  motivo_cancelamento: string | null
  itens: ItemTroca[]
}

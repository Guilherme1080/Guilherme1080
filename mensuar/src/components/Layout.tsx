import { useEffect, type ReactNode } from 'react'
import { Icone } from './Icone'
import { cx } from './ui'
import { ir, useApp } from '../lib/store'
import { diffDias } from '../lib/format'
import type { Ajuste } from '../lib/types'

type Item = { rota: string; rotulo: string; icone: string; destaque?: boolean; badge?: number }

/** Ajustes que pedem ação agora: retirar no alfaiate, avisar cliente ou atrasados. */
export function ajustesUrgentes(lista: Ajuste[], hoje: string) {
  return lista.filter(
    (a) =>
      (a.status === 'alfaiate' && diffDias(a.data_alfaiate, hoje) <= 0) ||
      (a.status === 'pronto' && !a.avisado_em) ||
      (a.status !== 'pronto' && diffDias(a.data_cliente, hoje) < 0),
  ).length
}

export function Layout({ rota, children }: { rota: string; children: ReactNode }) {
  const { usuario, admin, ajustesAbertos, hoje, contadores } = useApp()
  const urgentes = ajustesUrgentes(ajustesAbertos, hoje)
  const raiz = rota.split('/')[0]
  const lemb = contadores.lembretes + (admin ? contadores.aniversarios : 0)
  // vendedor: guelta perto do prazo (≤ 5 dias) ou venda no Pix prestes a sair da lista
  const guelta = admin ? 0 : (contadores.delta_prazo != null && contadores.delta_prazo <= 5 ? 1 : 0) + (contadores.delta_vencendo || 0)

  const itens: Item[] = admin
    ? [
        { rota: 'inicio', rotulo: 'Início', icone: 'inicio' },
        { rota: 'lembretes', rotulo: 'Lembretes', icone: 'sino', badge: lemb },
        { rota: 'nova-venda', rotulo: 'Venda', icone: 'plus', destaque: true },
        { rota: 'ajustes', rotulo: 'Ajustes', icone: 'tesoura', badge: urgentes },
        { rota: 'mais', rotulo: 'Mais', icone: 'mais', badge: contadores.delta_pedidos },
      ]
    : [
        { rota: 'inicio', rotulo: 'Início', icone: 'inicio' },
        { rota: 'clientes', rotulo: 'Clientes', icone: 'clientes' },
        { rota: 'lembretes', rotulo: 'Lembretes', icone: 'sino', badge: lemb },
        { rota: 'delta', rotulo: 'Guelta', icone: 'dinheiro', badge: guelta },
        { rota: 'mais', rotulo: 'Mais', icone: 'mais', badge: urgentes },
      ]

  const lateral: Item[] = admin
    ? [
        { rota: 'inicio', rotulo: 'Início', icone: 'inicio' },
        { rota: 'nova-venda', rotulo: 'Nova venda', icone: 'plus', destaque: true },
        { rota: 'vendas', rotulo: 'Vendas', icone: 'recibo' },
        { rota: 'clientes', rotulo: 'Clientes', icone: 'clientes' },
        { rota: 'lembretes', rotulo: 'Lembretes', icone: 'sino', badge: contadores.lembretes },
        { rota: 'aniversarios', rotulo: 'Aniversários', icone: 'bolo', badge: contadores.aniversarios },
        { rota: 'ajustes', rotulo: 'Ajustes', icone: 'tesoura', badge: urgentes },
        { rota: 'trocas', rotulo: 'Trocas', icone: 'atualizar' },
        { rota: 'cashback', rotulo: 'Cashback', icone: 'cupom' },
        { rota: 'delta', rotulo: 'Guelta', icone: 'dinheiro', badge: contadores.delta_pedidos },
        { rota: 'metas', rotulo: 'Metas', icone: 'alvo' },
        { rota: 'equipe', rotulo: 'Equipe', icone: 'equipe' },
        { rota: 'produtos', rotulo: 'Produtos', icone: 'caixa' },
        { rota: 'config', rotulo: 'Configurações', icone: 'config' },
        { rota: 'conta', rotulo: 'Minha conta', icone: 'usuario' },
      ]
    : [
        { rota: 'inicio', rotulo: 'Início', icone: 'inicio' },
        { rota: 'clientes', rotulo: 'Clientes', icone: 'clientes' },
        { rota: 'lembretes', rotulo: 'Lembretes', icone: 'sino', badge: contadores.lembretes },
        { rota: 'vendas', rotulo: 'Minhas vendas', icone: 'recibo' },
        { rota: 'ajustes', rotulo: 'Ajustes', icone: 'tesoura', badge: urgentes },
        { rota: 'trocas', rotulo: 'Trocas', icone: 'atualizar' },
        { rota: 'delta', rotulo: 'Guelta', icone: 'dinheiro', badge: guelta },
        { rota: 'conta', rotulo: 'Minha conta', icone: 'usuario' },
      ]

  const noMenu = new Set(itens.map((i) => i.rota))
  const ativo = (r: string) =>
    r === raiz || (r === 'lembretes' && raiz === 'aniversarios' && !noMenu.has('aniversarios')) || (r === 'mais' && !noMenu.has(raiz) && raiz !== 'aniversarios')

  // Número na aba do navegador / ícone do app
  useEffect(() => {
    const n = lemb + (admin ? contadores.delta_pedidos : 0)
    document.title = n ? `(${n}) Mens Wear` : 'Mens Wear'
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
    if (n && nav.setAppBadge) nav.setAppBadge(n).catch(() => {})
    else if (!n && nav.clearAppBadge) nav.clearAppBadge().catch(() => {})
  }, [lemb, admin, contadores.delta_pedidos])

  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca" onClick={() => ir('inicio')}>
          <img src="/logo-t.png" alt="" />
          <span>MENS WEAR</span>
        </div>
        <nav>
          {lateral.map((i) => (
            <a key={i.rota} href={`#/${i.rota}`} className={cx('lat-item', i.rota === raiz && 'on', i.destaque && 'lat-destaque')}>
              <Icone nome={i.icone} />
              <span>{i.rotulo}</span>
              {!!i.badge && <b className="badge">{i.badge}</b>}
            </a>
          ))}
        </nav>
        <div className="lat-usuario">
          <span className="avatar">{usuario?.nome?.[0]}</span>
          <div>
            <strong>{usuario?.nome}</strong>
            <small className="muted">{admin ? 'Administrador' : 'Vendedor'}</small>
          </div>
        </div>
      </aside>

      <header className="topo">
        <div className="marca" onClick={() => ir('inicio')}>
          <img src="/logo-t.png" alt="" />
          <span>MENS WEAR</span>
        </div>
        <button className="topo-usuario" onClick={() => ir('conta')} aria-label="Minha conta">
          <span className="avatar">{usuario?.nome?.[0]}</span>
        </button>
      </header>

      <main className="conteudo">{children}</main>

      <nav className="abas" aria-label="Navegação">
        {itens.map((i) => (
          <a key={i.rota} href={`#/${i.rota}`} className={cx('aba', ativo(i.rota) && 'on', i.destaque && 'aba-destaque')}>
            <span className="aba-ic">
              <Icone nome={i.icone} tam={i.destaque ? 26 : 22} />
              {!!i.badge && <b className="badge">{i.badge}</b>}
            </span>
            <span className="aba-rot">{i.rotulo}</span>
          </a>
        ))}
      </nav>
    </div>
  )
}

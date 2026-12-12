# Mens Wear · Sistema da Loja

Sistema de vendas, clientes, metas e ajustes (alfaiataria) da loja Mens Wear.
Feito para celular primeiro (funciona também no computador e pode ser instalado na tela inicial).

## Perfis
- **Administrador** (login da loja): registra vendas, cadastra clientes, metas, equipe e produtos, acompanha os ajustes e vê todos os painéis e rankings.
- **Vendedor** (Gabriel, Guilherme, Juan, Safyra): vê a própria meta (do mês e do dia), ranking, seus clientes (com cashback e próximos aniversários), suas vendas, os ajustes dos seus clientes, os lembretes pós-venda e a guelta. As abas Aniversários e Cashback são só da loja.
- No Início do administrador os valores de venda ficam **escondidos** até tocar no olhinho (o aparelho fica à vista dos clientes).

## Fidelidade (v2)
- **Aniversários**: data de nascimento no cadastro (ano opcional). A aba *Aniversários* mostra quem faz
  aniversário hoje, quem passou e quem vem por aí, com mensagem pronta no WhatsApp.
- **Lembretes pós-venda**: obrigado (4 dias), oferta de peças com base na compra (15), convite para o
  chopp (30) e aviso de cashback (45). Cada lembrete tem mensagem pronta assinada pelo vendedor
  ("bom dia / boa tarde / boa noite" conforme a hora). Se o cliente comprou de novo, os lembretes da
  compra anterior somem.
- **Cashback**: 10% de cada compra vira um cupom de uso único (código `MW…`). Na próxima compra o
  cliente paga no mínimo 63% (o cashback cobre até 37%). O que sobrar do cupom vira um cupom novo.
  O cupom vale 45 dias. A compra em que o cliente usa cashback não gera cashback novo.
  Cancelar uma venda devolve o cashback usado e anula o gerado.
- **Guelta**: 3% do vendedor nas vendas no Pix, no preço de tabela (sem desconto, sem cashback e sem peça
  vendida abaixo da tabela). O vendedor lança com foto do
  comprovante e da boleta e pede o pagamento; o administrador confere, recusa o que não estiver certo
  e autoriza. As fotos são apagadas 20 dias depois da decisão.
- Tudo isso (percentuais, prazos, formas de pagamento e textos das mensagens) se ajusta em
  *Mais › Configurações*. Os números vermelhos no menu mostram o que falta fazer hoje.

## Produtos, promoção, trocas e tamanhos (v3)

- **Preço de tabela e preço mínimo** em *Mais › Produtos*. Na venda, o valor já vem com o preço de tabela; o
  vendedor pode negociar até o mínimo (o sistema avisa quando passa do limite). Vendida abaixo da tabela, a venda
  não entra na guelta.
- **Promoção leve X, pague Y** por produto (ex.: Camisa Off Lauren, leve 4 pague 3). A peça grátis entra na venda
  como **brinde** (valor zero), então a baixa sai com as 4 peças. O sistema confere quantos brindes cabem.
- **Trocas** (*Trocas* no menu): o que voltou, o que o cliente levou, a diferença e como foi paga ou devolvida
  (inclusive vale-troca). Fica no histórico do cliente e gera comprovante para WhatsApp. Só o administrador registra
  e cancela. A diferença das trocas não entra no faturamento nem nas metas.
- **Tamanhos**: camisas até G10, calçados de 37 a 43, calças e paletós por número. O cliente tem tamanho do sapato.

## Stack
- Frontend: React + Vite + TypeScript (pasta `src/`), hospedado na Vercel.
- Banco: Postgres no Supabase. Tabelas no schema privado `app`; o site só acessa funções RPC
  (`supabase/schema.sql`) que validam a sessão. Senhas com bcrypt.

## Configuração
1. Rode `supabase/schema.sql` e depois `supabase/seed_produtos.sql` no SQL Editor do Supabase.
2. Crie os usuários (senha provisória — cada um troca no primeiro acesso):
   ```sql
   insert into app.usuarios (nome, usuario, senha_hash, papel, vende) values
     ('Loja Mens Wear', 'admin', extensions.crypt('SENHA-AQUI', extensions.gen_salt('bf', 10)), 'admin', false);
   ```
3. Na Vercel, use a pasta `mensuar` como Root Directory. O endereço do Supabase e a chave pública
   (publishable) ficam em `.env.production`; nunca coloque a chave secreta (service_role) aqui.

## Publicação
O projeto `mensuar` da Vercel está ligado a este repositório: cada envio ao branch `main`
publica o site em https://mensuar.vercel.app. Outros branches geram só uma versão de teste.

## Desenvolvimento local
```bash
npm install
# Postgres local + servidor que imita o Supabase:
DATABASE_URL=postgres://... npm run dev:api
echo "VITE_SUPABASE_URL=http://localhost:54321" > .env.local
echo "VITE_SUPABASE_ANON_KEY=dev" >> .env.local
npm run dev
```

# Mensuar · Sistema da Loja

Sistema de vendas, clientes, metas e ajustes (alfaiataria) da loja Mensuar.
Feito para celular primeiro (funciona também no computador e pode ser instalado na tela inicial).

## Perfis
- **Administrador** (login da loja): registra vendas, cadastra clientes, metas, equipe e produtos, acompanha os ajustes e vê todos os painéis e rankings.
- **Vendedor** (Gabriel, Guilherme, Juan, Safyra): vê a própria meta (do mês e do dia), ranking, seus clientes (com botão de WhatsApp), suas vendas e os ajustes dos seus clientes.

## Stack
- Frontend: React + Vite + TypeScript (pasta `src/`), hospedado na Vercel.
- Banco: Postgres no Supabase. Tabelas no schema privado `app`; o site só acessa funções RPC
  (`supabase/schema.sql`) que validam a sessão. Senhas com bcrypt.

## Configuração
1. Rode `supabase/schema.sql` e depois `supabase/seed_produtos.sql` no SQL Editor do Supabase.
2. Crie os usuários (senha provisória — cada um troca no primeiro acesso):
   ```sql
   insert into app.usuarios (nome, usuario, senha_hash, papel, vende) values
     ('Loja Mensuar', 'admin', extensions.crypt('SENHA-AQUI', extensions.gen_salt('bf', 10)), 'admin', false);
   ```
3. Na Vercel, defina `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (chave pública/publishable) e use a pasta `mensuar` como Root Directory.

## Desenvolvimento local
```bash
npm install
# Postgres local + servidor que imita o Supabase:
DATABASE_URL=postgres://... npm run dev:api
echo "VITE_SUPABASE_URL=http://localhost:54321" > .env.local
echo "VITE_SUPABASE_ANON_KEY=dev" >> .env.local
npm run dev
```

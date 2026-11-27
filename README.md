# Rota Fácil — Roteirizador de Entregas (Custo R$ 0,00)

Aplicativo web instalável (PWA) feito especialmente para entregadores usarem no celular com uma mão só, alto contraste sob luz do sol e integração direta com **Waze** ou **Google Maps** mantendo o **número exato da casa**.

---

## Como colocar no ar de graça em 5 passos simples

### Passo 1 — Criar sua conta gratuita na Geoapify (sem cartão de crédito)
1. Acesse **[myprojects.geoapify.com](https://myprojects.geoapify.com/)** e clique em **Sign Up** (pode entrar com sua conta Google).
2. Crie um projeto novo (exemplo: `Rota Facil`) — o plano gratuito oferece **3.000 créditos por dia** sem pedir cartão de crédito.
3. Na aba **API Keys**, copie a sua chave gerada.

### Passo 2 — Configurar no computador (para testar localmente)
1. Copie o arquivo `.env.example` para `.env.local` na raiz do projeto.
2. Cole sua chave na variável `GEOAPIFY_API_KEY`:
   ```env
   GEOAPIFY_API_KEY=cole_sua_chave_aqui
   ```
3. Instale as dependências e rode o aplicativo:
   ```bash
   npm install
   npm run dev
   ```
4. Abra `http://localhost:3000` no navegador.

> **Segurança:** A variável `GEOAPIFY_API_KEY` fica protegida apenas no servidor (`src/lib/geoapify.ts` e `src/app/api/*`). Nunca a envie para o GitHub nem adicione `NEXT_PUBLIC_`.

### Passo 3 — Subir de graça na Vercel
1. Suba o projeto para um repositório no seu GitHub (sem o `.env.local`, que já está no `.gitignore`).
2. Acesse **[vercel.com](https://vercel.com)**, entre com o GitHub e clique em **Add New → Project**.
3. Selecione o repositório do **Rota Fácil**.
4. Antes de clicar em **Deploy**, abra a seção **Environment Variables**, adicione:
   - **Name:** `GEOAPIFY_API_KEY`
   - **Value:** *(cole sua chave da Geoapify)*
5. Clique em **Deploy**. Em cerca de 1 minuto você terá um link `https://seu-app.vercel.app` 100% gratuito e com HTTPS.

### Passo 4 — Instalar no celular Android do entregador
1. Abra o link da Vercel no **Google Chrome** do celular Android.
2. Toque no aviso **"Instalar Rota Fácil"** ou toque nos **3 pontinhos (`⋮`)** no canto superior direito do Chrome.
3. Escolha **"Adicionar à tela inicial"** (ou **"Instalar aplicativo"**) e confirme.
4. Pronto! O ícone verde do **Rota Fácil** vai aparecer na tela do celular como um aplicativo de verdade, abrindo em tela cheia.

### Passo 5 — Como usar na rua no dia a dia
1. **Saída:** Toque em **Usar onde estou agora (GPS)** ou digite sua casa/depósito e marque para deixar salvo.
2. **Entregas:** Digite a rua e o número, fale no **microfone** ou toque em **Colar vários do WhatsApp** para importar uma lista inteira de clientes.
3. **Rota:** Toque em **MONTAR MEU ROTEIRO**. Na rua, basta tocar em **ABRIR NO WAZE** (ou **GOOGLE MAPS**) e, ao finalizar a entrega, tocar em **JÁ ENTREGUEI ✓**.
   - Se a internet oscilar ou acabar a cota diária da API, o próprio aplicativo ordena as entregas por proximidade automaticamente, sem deixar você na mão.

---

## Comandos úteis de desenvolvimento

- `npm run dev` — inicia o servidor de desenvolvimento
- `npm run test` — executa os testes automatizados (Vitest)
- `npm run typecheck` — verifica tipagem TypeScript (`tsc --noEmit`)
- `npm run lint` — verifica regras de lint (ESLint)
- `npm run build` — gera o build de produção

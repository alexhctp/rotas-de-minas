# 🗺️ Rotas de Minas — Guia da Comunidade & Calendário Estadual

Aplicativo interativo para posts do Reddit construído com **Devvit Web (React + Express + Redis)**, pensado para comunidades estaduais brasileiras compartilharem lugares fora do óbvio e acompanharem eventos locais em um só lugar — direto dentro do post, no navegador ou no app mobile.

---

## ✨ Funcionalidades

### 🗺️ Roteiros Fora do Óbvio
- Descoberta colaborativa de **Trilhas, Cachoeiras, Gastronomia, Cultura, Mirantes** e outros destinos sugeridos pelos próprios membros do subreddit.
- Cada card exibe cidade/região, categoria, descrição curta, destaque visual para a **💡 Dica de Ouro** (ex.: *"chegue cedo"*, *"precisa de 4x4"*), galeria com **até 3 fotos**, autor (`u/username`) e botão interativo **👍 Recomendo**.
- Ordenação automática pelos roteiros mais recomendados pela comunidade.

### 📅 Calendário Estadual
- Agenda colaborativa de **Festas Típicas, Festivais, Feiras, Shows e Encontros**, exibindo apenas eventos futuros ordenados cronologicamente.
- Cada card traz bloco de data em destaque, período completo, cidade/região, categoria, galeria com **até 3 fotos**, link externo opcional para programação/ingressos e botão interativo **🎟️ Eu vou**.

### 📱 Experiência otimizada para Reddit (Web e Mobile)
- **Modo Inline sem *scroll traps*:** navegação por botões (`‹ Anterior` / `Próximo ›`) dentro do feed do Reddit para não interferir nos gestos nativos de rolagem, com voto e confirmação de presença rápidos.
- **Modo Tela Cheia (*Expanded Mode*):** visualização completa com barra de rolagem dedicada, filtro por categoria, busca por cidade/região, lightbox de fotos e modal **+ Sugerir** com compressão automática e envio de até 3 fotos pelo CDN do Reddit (`i.redd.it`).
- **Dados iniciais automáticos:** na primeira carga com o Redis vazio, o servidor popula exemplos fictícios de roteiros e eventos para demonstração imediata.

---

## 🛠️ Como usar no seu Subreddit

1. Instale o aplicativo **Rotas de Minas** no subreddit desejado.
2. Ao instalar, o trigger `onAppInstall` cria automaticamente o primeiro post interativo.
3. Sempre que quiser publicar um novo guia, abra o menu **`...`** do subreddit (como moderador) e clique em **"Criar Guia Rotas de Minas"**.

---

## 💻 Stack Técnica

- **Plataforma:** [Reddit Devvit Web](https://developers.reddit.com/) (`@devvit/web` `0.15.6`)
- **Frontend:** React 19, TypeScript, Tailwind CSS 4, Vite
- **Backend:** Express 5, TypeScript, esbuild (bundle CommonJS)
- **Persistência e Mídia:** Devvit Redis (armazenamento por Hash), Reddit API (`reddit`) e Reddit Media CDN (`media.upload`)

---

## 📁 Estrutura do Projeto

```text
├── devvit.example.json           # Modelo de configuração do Devvit (copie para devvit.json)
├── package.json                  # Scripts e dependências
├── vite.config.ts                # Build do cliente (dist/client)
├── tsconfig.client.json          # TypeScript do cliente (browser)
├── tsconfig.server.json          # TypeScript do servidor (Node)
└── src/
    ├── shared/
    │   └── types.ts              # Tipos compartilhados (RoteiroItem, EventoItem, API)
    ├── server/
    │   └── index.ts              # Servidor Express, Redis, Media upload e rotas Devvit
    └── client/
        ├── App.tsx               # Interface principal (Inline Mode + Expanded Mode)
        ├── api.ts                # Cliente HTTP tipado para a API
        ├── index.css             # Tailwind CSS e estilização da barra de rolagem
        ├── utils/
        │   └── image.ts          # Redimensionamento e compressão de imagens no cliente
        └── components/
            ├── RoteiroCard.tsx   # Card de roteiro com Dica de Ouro e voto "Recomendo"
            ├── EventoCard.tsx    # Card de evento com data destacada e RSVP "Eu vou"
            ├── FotoGaleria.tsx   # Grade responsiva (1–3 fotos) e lightbox nativo
            └── SugerirModal.tsx  # Modal nativo para sugerir roteiro/evento com fotos
```

---

## 🔌 Endpoints da API

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/api/init` | Retorna o username atual do Reddit, roteiros ordenados por votos e eventos futuros ordenados por data (com seed automático se o Redis estiver vazio). |
| `POST` | `/api/roteiros` | Cria um novo roteiro vinculado ao usuário logado no Reddit. |
| `POST` | `/api/roteiros/:id/vote` | Alterna o voto **"Recomendo"** do usuário atual. |
| `POST` | `/api/eventos` | Cria um novo evento estadual vinculado ao usuário logado no Reddit. |
| `POST` | `/api/eventos/:id/rsvp` | Alterna a confirmação **"Eu vou"** do usuário atual. |
| `POST` | `/api/upload-foto` | Valida e envia uma imagem (JPG, PNG ou WebP) para o CDN do Reddit (`i.redd.it`). |
| `POST` | `/internal/on-app-install` | Cria o post interativo inicial ao instalar o app no subreddit. |
| `POST` | `/internal/menu/post-create` | Cria um novo post interativo a partir do menu de moderação do subreddit. |

---

## 🚀 Desenvolvimento Local

### Pré-requisitos
- Node.js 22+
- Conta de desenvolvedor no Reddit com CLI do Devvit autenticado (`npx devvit login`)

### Passo a passo

1. **Instale as dependências:**
   ```bash
   npm install
   ```

2. **Crie o arquivo `devvit.json` local a partir do modelo:**
   ```bash
   cp devvit.example.json devvit.json
   ```
   Edite `dev.subreddit` em `devvit.json` com o nome do seu subreddit de testes (o arquivo `devvit.json` é ignorado pelo Git).

3. **Verifique tipos e gere o build de produção:**
   ```bash
   npm run typecheck
   npm run build
   ```

4. **Inicie o playtest no Reddit:**
   ```bash
   npm run dev
   ```
   Abra a URL de playtest exibida no terminal para testar o app ao vivo no seu subreddit de desenvolvimento.

5. **Publicação para revisão no Reddit:**
   ```bash
   npm run build
   npx devvit publish --public
   ```

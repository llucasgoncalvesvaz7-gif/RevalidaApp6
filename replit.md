# Revalida — 2ª Fase

Plataforma de estudos para médicos que se preparam para a prova prática do Revalida (OSCE), com treino multiplayer em tempo real, checklists clínicos, gamificação e chat entre usuários.

## Run & Operate

- `pnpm --filter @workspace/revalida run dev` — rodar o frontend (porta 21831, path `/`)
- `pnpm run typecheck` — checar tipos em todos os pacotes
- `pnpm run build` — typecheck + build
- Secrets necessários: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React 19, Vite 7, Tailwind CSS v4
- Backend: Supabase (Auth + Realtime + PostgreSQL)
- Routing: wouter
- Animations: framer-motion
- UI: shadcn/ui + Radix primitives

## Where things live

```
artifacts/revalida/
  src/
    pages/           — uma página por rota
      admin/         — painel admin (checklists, resumos, notícias, observabilidade)
      training/      — fluxo de treino (seleção de papel, config, estação)
      Conversas.tsx  — chat global (v1)
    components/
      chat/          — design system do chat (ChatGlassPanel, ChatGlassButton, ChatMessageBubble, ChatInputBar)
      training/      — componentes do treino multiplayer
      ui/            — shadcn/ui base components
    contexts/
      AuthContext.tsx       — auth via Supabase
      RealtimeContext.tsx   — presença multiplayer
      TrainingContext.tsx   — estado da sessão de treino
    lib/
      chatService.ts         — fetch/send/subscribe chat global
      supabase.ts            — cliente Supabase
      trainingData.ts        — dados/tipos do treino
      [*Service.ts]          — serviços por domínio
  supabase/            — migrations SQL numeradas (01–10)
```

## Architecture decisions

- **Chat isolado do multiplayer**: o `chatService.ts` usa um canal Supabase separado (`chat_global_realtime`) sem tocar no `RealtimeStateManager` usado pelo treino.
- **Sender denormalizado no chat**: `sender_name` é gravado junto com a mensagem para evitar joins em tempo real — troca-off de espaço por velocidade de leitura.
- **Deduplicação por Set de IDs**: o chat mantém um `Set<string>` de IDs vistos para ignorar eventos realtime duplicados (INSERT que volta pelo canal após o próprio usuário enviar).
- **Agrupamento de mensagens**: mensagens consecutivas do mesmo remetente ocultam avatar/nome repetido, reduzindo ruído visual.
- **Realtime via `postgres_changes`**: usa o canal `postgres_changes` do Supabase em vez de Broadcast, garantindo persistência mesmo se o usuário entrar após o envio.

## Product

- **Treino multiplayer**: simulação OSCE com papéis médico/paciente em tempo real, convites, matchmaking, timer sincronizado, recovery de sessão
- **Checklists clínicos**: builder admin com blocos (roteiro, tarefas, PEP, impressos, classificação)
- **Gamificação**: XP, níveis, streak diário, conquistas, rankings
- **Conteúdo**: resumos por especialidade, notas pessoais, notícias, plano de estudos
- **Chat**: canal global em tempo real (v1); base pronta para diretas e grupos
- **Admin**: gerenciamento de checklists, resumos, notícias, usuários e observabilidade

## User preferences

- Todo código incremental e isolado — não quebrar features existentes
- Não alterar: multiplayer, XP, rankings, conquistas, checklists, notas, admin, auth

## Gotchas

- **Migrations SQL**: rodar manualmente no Supabase SQL Editor (pasta `supabase/`)
- `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` são obrigatórios — app não funciona sem eles
- Chat global requer que a tabela `chat_messages` exista no Supabase e que Realtime esteja habilitado para ela
- **Não usar** `pnpm dev` na raiz — usar o workflow `artifacts/revalida: web`

## Pointers

- Design system do chat: `src/components/chat/`
- Serviço de chat: `src/lib/chatService.ts`
- Migration do chat: `supabase/10_chat_global.sql`
- Ver `pnpm-workspace` skill para estrutura do monorepo

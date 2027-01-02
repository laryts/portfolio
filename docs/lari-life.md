# Lari's life — painel pessoal em `/life`

Área privada do portfólio para organizar a vida: hoje, tarefas, metas, hábitos,
finanças (com gráficos e investimentos), desejos, projetos, calendário, bem-estar,
momentos, pessoas, viagens, lar & gatos e mercado.

## Como funciona

- **Acesso:** a página `/life` pede uma senha. As rotas de dados exigem um cookie
  httpOnly assinado; sem a senha nada é devolvido pelo servidor.
- **Banco:** Postgres no Neon, acessado com Drizzle ORM. Cada coleção do app é uma tabela
  (`life_tasks`, `life_transactions`, `life_books`...). O item completo fica em `data` (jsonb),
  com colunas de data e posição para consultas e ordem.
- **Cache local:** o navegador guarda uma cópia para abrir na hora e funcionar offline;
  alterações pendentes são enviadas quando a conexão volta.
- **Vários aparelhos:** computador e celular leem o mesmo banco.

## Configurar o banco (uma vez)

1. Na Vercel, abra o projeto → **Storage → Marketplace → Neon** e conecte. A variável `DATABASE_URL` é criada.
2. Nada mais a fazer: o deploy roda `pnpm db:migrate` antes da build (script `vercel-build`), então as tabelas são criadas e atualizadas automaticamente.
   Para rodar a migração manualmente, use `DATABASE_URL="postgres://..." pnpm db:migrate`.

Para desenvolver localmente, use qualquer Postgres (por exemplo, `docker run -p 5432:5432 -e POSTGRES_PASSWORD=dev postgres:16`)
e defina `DATABASE_URL=postgres://postgres:dev@localhost:5432/postgres` no `.env.local`.
Sem `DATABASE_URL` em desenvolvimento, os dados vão para `.life-data/` (ignorado pelo git).

## Variáveis de ambiente

| Variável | Obrigatória | O que é |
| --- | --- | --- |
| `LIFE_PASSCODE` | sim | Senha para entrar em `/life`. |
| `LIFE_SESSION_SECRET` | não | Chave usada para assinar a sessão. Se ausente, usa a própria `LIFE_PASSCODE`. |
| `DATABASE_URL` | sim em produção | Conexão Postgres (Neon). |

Para gerar novas migrações depois de mudar `lib/life/db/schema.ts`: `pnpm db:generate`.

## Rotas

- `/life` — o app (fora do sistema de idiomas; não é indexado).
- `/api/life/session` — `GET` estado da sessão, `POST` login, `DELETE` sair.
- `/api/life/data` — `GET` carrega os dados, `PUT` grava o documento inteiro (transação no banco).

## Estrutura do código

- `lib/life/` — tipos, datas, formatação, cálculos puros (`selectors.ts`), auth e storage do servidor (`server/store.ts`).
- `lib/life/db/` — schema do Drizzle e conexão com o Postgres. Migrações em `drizzle/`.
- `components/life/` — store cliente (`store.tsx`), tema, shell de navegação, primitivos de UI e uma pasta `views/` por módulo.
- `app/life/` — rota e estilos próprios (`life.css`), com tokens de cor para claro e escuro.

## Meu ano (`#ano`)

Metas, planos e sonhos do ano, pensados para quem esquece e tem dificuldade com constância.

**Meta é o destino, hábito é o que se faz.** Só o hábito é marcado; a meta avança sozinha:

| Medida da meta | De onde vem o número |
| --- | --- |
| `habito` | dias marcados nos hábitos ligados a ela |
| `livros` | livros marcados como lidos em **Leitura** |
| `numero` | botões **+1** no site ou a pergunta de domingo no bot |

- No máximo 3 metas em foco; o resto espera na fila. Metas sem ano aparecem no fim de **Meu ano**.
- Um passo já "salva" a semana; não há sequência que zera.
- A tela **Hoje** mostra os hábitos do dia, marcáveis com um toque.
- Aba **Mural** (vision board, mood board, palavra do ano e carta) e aba **Ano** (uma casa por semana e revisão mensal).
- "Adicionar à agenda" baixa um `.ics` com lembrete semanal e revisão mensal.
- Metas antigas (marcadas direto) viram meta + hábito ao carregar (`lib/life/goals.ts`), sem perder as marcações.

Mural, palavra, carta e revisões ficam em `years` (tabela `life_meta`); as fotos, reduzidas no navegador, ficam em
`life_kv` e são servidas por `/api/life/images/[id]` somente com sessão válida. Nenhuma migração de banco é necessária.

## Google Calendar

Mostra seus eventos do Google Calendar no `/life` (calendário, agenda do Hoje). Você pode criar, editar e excluir eventos direto no Google, pela aba **Calendário**. Os eventos não são copiados para o app: são buscados a cada abertura.
Quem conectou antes da permissão de escrita precisa reconectar (o botão aparece na janela do evento).

### Configurar no Google Cloud (uma vez)

1. Em console.cloud.google.com, crie um projeto e ative a **Google Calendar API** (APIs & Services → Library).
2. Em **OAuth consent screen**, escolha *External*, dê um nome ao app e adicione os escopos
   `.../auth/calendar.events` e `.../auth/calendar.calendarlist.readonly`. Inclua o seu e-mail como *test user*.
   Recomendo publicar o app (*Publish app*): em modo de teste o Google expira o acesso a cada 7 dias.
3. Em **Credentials → Create credentials → OAuth client ID**, tipo *Web application*, e em
   *Authorized redirect URIs* adicione:
   - `https://larissasoares.dev/api/life/google/callback`
   - `http://localhost:3000/api/life/google/callback` (para desenvolvimento)

### Variáveis de ambiente

| Variável | Obrigatória | O que é |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | sim | Client ID do OAuth. |
| `GOOGLE_CLIENT_SECRET` | sim | Client secret do OAuth. |
| `GOOGLE_REDIRECT_URI` | não | Padrão: `NEXT_PUBLIC_SITE_URL` + `/api/life/google/callback`. |

Depois de configurar, abra `/life`, vá em **Calendário** e toque em **Conectar Google Calendar**.
O refresh token é guardado cifrado (AES-256-GCM) no mesmo armazenamento do app.
Para desconectar, use o botão **Desconectar** na tela de calendário.

## Telegram + IA

Fale com o bot ("gastei 42 no mercado", "lembra de ligar pro vet sexta", "fiz a caminhada") e ele registra no `/life`.
Todo dia de manhã chega o resumo, com botões para marcar passos e hábitos.

### Configurar (uma vez)

1. No Telegram, fale com **@BotFather**, mande `/newbot` e guarde o token.
2. Na Vercel (Settings → Environment Variables), crie as variáveis abaixo e faça um novo deploy.
3. Mande qualquer mensagem ao seu bot: ele responde o seu chat id. Salve em `TELEGRAM_CHAT_ID` e faça o deploy.
4. Logada no `/life`, abra `/api/telegram/setup` no mesmo navegador.

| Variável | Obrigatória | O que é |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | sim | Token do BotFather. |
| `TELEGRAM_WEBHOOK_SECRET` | sim | Texto aleatório longo (letras, números, `_`, `-`). |
| `TELEGRAM_CHAT_ID` | sim | Só essa conversa é atendida. |
| `ANTHROPIC_API_KEY` | para IA | Chave de API do console da Anthropic (a assinatura do claude.ai não serve). |
| `OPENROUTER_API_KEY` / `NVIDIA_API_KEY` | não | Outros provedores. |
| `AI_MODEL` | não | Padrão: `anthropic:claude-haiku-5-5`. |
| `CRON_SECRET` | para o resumo | Texto aleatório; a Vercel o envia ao cron. |
| `LIFE_TIMEZONE` | não | Padrão: `America/Sao_Paulo`. |

- Trocar de modelo pelo celular: `/modelo openrouter <id>`, `/modelo nvidia <id>`, `/modelo padrao`. O modelo precisa aceitar ferramentas.
- **Manhã** (11h UTC, 8h em São Paulo): o que há hoje (agenda do app e do Google, tarefas), sem botões.
  No domingo, também a semana que vem e a proposta de horários (`/semana`).
- **Noite** (0h UTC, 21h em São Paulo): botões dos hábitos e o placar do ano (`/noite`). No domingo, também a
  revisão da semana (`/semana`, junto com o que vem) e a pergunta das metas sem hábito.
  Às 22h (1h UTC), se ainda houver hábito por marcar, chega um lembrete curto.
  No dia 1º de manhã chega o mês (`/mes`); no último dia à noite, o fechamento do mês. No plano Hobby a Vercel pode atrasar até cerca de uma hora.
- **Privacidade:** o que você escreve e o que as ferramentas consultam vai para o provedor escolhido. Planos gratuitos costumam registrar ou treinar com os dados.
- A IA só lê, acrescenta, marca e renomeia hábitos; não apaga.
- **Google Calendar pelo bot:** lista, cria e edita eventos. Excluir sempre pede um toque de confirmação.
- **Hábitos:** `/habito nome` cria, `/habitos` apaga (com confirmação) e renomear é só pedir.
- **Agenda:** a conversa consulta o calendário do app e o Google Calendar (se conectado em **Calendário**).
- **Rotina:** conte preferências ("treino de manhã não funciona"). `/rotina` mostra e apaga; também aparece em **Meu ano**.
- **Semana:** o que for aceito na proposta entra no calendário do `/life` (com o Google conectado e com permissão de escrita, vai para o Google Calendar).

## Sincronização

O site grava informando a versão de onde partiu (`X-Life-Base`). Se o bot ou outro aparelho gravou antes,
o servidor responde `409` com a versão atual e o site mescla as duas (`lib/life/merge.ts`).

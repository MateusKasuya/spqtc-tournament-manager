---
status: accepted
date: 2026-12-22
---

# Saída do Supabase: banco no Neon Free e login com Better Auth

Substitui o ADR 0003 (e2e contra Supabase local).

O app sai do Supabase. O banco vai para o Neon Free (us-east-1, pela integração do Marketplace da Vercel), o login passa a ser o Better Auth rodando dentro do app, e a Mesa ao vivo deixa o Realtime e passa a perguntar a versão da mesa a cada 3 segundos. O motivo é custo: no Torneio CONFRA (19/12/2026) a instância Nano do Supabase Free (0,5 GB) ficou sem memória, rodando em swap mesmo parada (250 a 370 MB de swap), e esgotou o orçamento de Disk IO com só 3 aparelhos conectados. O plano Pro (US$ 25/mês) resolve, mas é inviável para o grupo. O banco tem 30 MB e o app usava do Supabase só o login, duas leituras pela API e o Realtime da mesa.

## Considered Options

- **Ficar no Supabase Free com ajustes** (menos cache do Postgres, sem Realtime, menos conexões): rejeitada. A máquina já ficava em swap sem nenhum acesso, e a maior parte da memória é do próprio pacote do Supabase.
- **Supabase Pro com compute Micro**: resolve, mas custa US$ 25/mês. Rejeitada pelo custo.
- **Só o banco no Neon, login no Supabase**: rejeitada. O id do perfil depende da conta do Supabase, o login continuaria na Nano frágil e o projeto Free pausa após 1 semana sem uso.
- **Neon Auth** no lugar do Better Auth: rejeitada para não prender o login ao Neon e para os testes rodarem num Postgres comum.
- **Serviço de tempo real de terceiros (Pusher, Ably) ou SSE** para a mesa: rejeitada. Com poucas telas, perguntar a versão é mais simples e não depende de mais nenhum serviço.

## Consequences

- A tabela `users` vira a tabela de contas do Better Auth, com os ids atuais mantidos. As senhas bcrypt do Supabase são importadas, e o bcrypt fica como algoritmo de todas as senhas. Ninguém precisa recadastrar.
- Sem provedor de e-mail: o cadastro fica aberto sem confirmação, e quem esquece a senha recebe uma Senha temporária de um Admin.
- Um gatilho no banco aumenta a versão do torneio a cada mudança no torneio, nos participantes e nas estruturas de blinds e de prêmios. Só a Mesa ao vivo consulta essa versão.
- O app usa a URL com pooler do Neon pelo postgres.js (mantendo uma query por conexão), e as migrations no build usam a URL direta. Local e preview usam um branch dev do Neon, nunca o banco de produção.
- A máquina do Neon vai de 0,25 a 1 CU e desliga após 5 min sem uso, para caber nas 100 CU-horas grátis do mês. Se elas acabarem, o banco fica fora do ar até o mês seguinte.
- Os e2e passam a rodar contra um Postgres 17 em Docker. As migrations específicas do Supabase (RLS, gatilho de cadastro, publicação de Realtime) ficam inertes fora dele e não são apagadas.
- A virada é única, ensaiada antes num deploy de preview com cópia do banco. Se o teste rápido falhar durante a janela, voltamos para o Supabase. O projeto do Supabase fica no Free, parado, até um torneio real rodar bem no Neon, e só então é apagado.

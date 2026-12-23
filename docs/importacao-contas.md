# Importação das Contas do Supabase

Passo da virada para o Neon (ADR 0008, #197). Roda depois de copiar os dados (`public` e `drizzle`) para o Neon, com as escritas congeladas.

```sh
SUPABASE_DATABASE_URL='<conexão do Supabase>' NEON_DATABASE_URL='<conexão direta do Neon>' pnpm contas:importar
```

- Passe as duas URLs só no ambiente do comando. Não as grave no `.env.local` nem no repositório.
- No Supabase o script só lê `auth.users` (id, e-mail e hash bcrypt), numa transação read only.
- No Neon ele grava uma credencial de e-mail e senha para cada Conta de `users` com o mesmo id. Todos entram com a senha de antes.
- É idempotente: a Conta que já tem credencial não é tocada. Rodar de novo não duplica nada nem desfaz uma senha trocada depois.
- Ao final, ele informa quantas credenciais importou e lista, só pelo id, as Contas sem senha no Supabase e as que não têm par em `users`.
- Código de saída: 0 com tudo importado, 1 se alguma Conta ficou sem par, 2 se não conseguiu importar.
- Ensaie no preview com a cópia do banco, apontando `NEON_DATABASE_URL` para o branch dev do Neon, antes de rodar em produção.

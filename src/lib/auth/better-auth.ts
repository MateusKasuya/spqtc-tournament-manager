import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import bcrypt from "bcryptjs";
import { db } from "@/db";
import { credentials, sessions, users, verifications } from "@/db/schema";

const DAY_SECONDS = 60 * 60 * 24;
const BCRYPT_COST = 10;

// Configuração do Better Auth (ADR 0008). Só o módulo de autenticação
// (src/lib/auth) o usa; o resto do app passa por ele. Os cookies de sessão vão
// ao navegador pelo próprio módulo (actions e barreira de rotas), sem o plugin
// nextCookies.
export const auth = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: users, session: sessions, account: credentials, verification: verifications },
  }),
  user: {
    fields: { image: "avatarUrl" },
    additionalFields: {
      // Papel da Conta; nasce Comum. Vai no cache da sessão, então quem perde o
      // papel Admin o perde em até 5 min.
      role: { type: "string", required: false, defaultValue: "player", input: false },
    },
  },
  // Cadastro aberto e sem confirmação de e-mail: a Conta já entra.
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    autoSignIn: true,
    requireEmailVerification: false,
    // bcrypt no lugar do scrypt padrão: as senhas importadas do Supabase são bcrypt.
    password: {
      hash: (password) => bcrypt.hash(password, BCRYPT_COST),
      verify: ({ hash, password }) => bcrypt.compare(password, hash),
    },
  },
  // 30 dias, renovados a cada dia de uso. O cookie de cache (assinado, 5 min)
  // evita ir ao banco a cada página.
  session: {
    expiresIn: 30 * DAY_SECONDS,
    updateAge: DAY_SECONDS,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  advanced: {
    // Ids uuid em todas as tabelas, como os das Contas vindas do Supabase.
    database: { generateId: () => randomUUID() },
  },
  telemetry: { enabled: false },
});

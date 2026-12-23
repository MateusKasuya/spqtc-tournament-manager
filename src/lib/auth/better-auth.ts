import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import bcrypt from "bcryptjs";
import { db } from "@/db";
import { credentials, sessions, users, verifications } from "@/db/schema";

const DAY_SECONDS = 60 * 60 * 24;
const BCRYPT_COST = 10;

// Sem o plugin nextCookies: os cookies de sessão vão ao navegador pelo próprio
// módulo de autenticação (actions e barreira de rotas).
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
      // Vai no cache da sessão: as páginas veem a perda do papel Admin em até 5 min;
      // as actions, na hora (requireAdmin confere no banco).
      role: { type: "string", required: false, defaultValue: "player", input: false },
    },
  },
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
  session: {
    expiresIn: 30 * DAY_SECONDS,
    updateAge: DAY_SECONDS,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  advanced: {
    // uuid, como os ids das Contas vindas do Supabase.
    database: { generateId: () => randomUUID() },
  },
  telemetry: { enabled: false },
});

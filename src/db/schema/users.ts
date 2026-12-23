import { pgTable, uuid, text, timestamp, boolean } from "drizzle-orm/pg-core";

// Contas (CONTEXT.md, Acesso). É também a tabela de usuários do Better Auth
// (src/lib/auth): `emailVerified` e `updatedAt` são colunas que ele exige, e a
// foto dele (`image`) é o `avatarUrl`.
export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  nickname: text("nickname").unique(),
  role: text("role", { enum: ["admin", "player"] }).notNull().default("player"),
  avatarUrl: text("avatar_url"),
  emailVerified: boolean("email_verified").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

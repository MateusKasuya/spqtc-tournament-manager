// Roda um comando com o app apontado para o Postgres local do e2e:
//   tsx e2e/with-local-db.ts drizzle-kit migrate
// Estas variáveis vencem as do .env.local (dotenv e Next não sobrescrevem o que
// já está no ambiente).
import { spawnSync } from "node:child_process";
import { localDb } from "./support/local-db";

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error("Uso: tsx e2e/with-local-db.ts <comando> [args...]");
  process.exit(1);
}

const result = spawnSync(command, args, {
  stdio: "inherit",
  env: { ...process.env, ...localDb().appEnv },
});
process.exit(result.status ?? 1);

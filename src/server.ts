import { buildApp } from './build-app.js';
import { readEnv } from './shared/infrastructure/config/env.js';

// Único ponto que lê o ambiente do processo e sobe o servidor.
const env = readEnv();
const app = buildApp(env).listen(env.PORT);

console.log(
  `🚀 API em http://localhost:${app.server?.port} — docs em /openapi`,
);

// O Kubernetes manda SIGTERM no rollout e no scale-down (incl. o HPA). Sem tratar,
// o processo é morto no meio: requisição em voo cortada, e-mail fire-and-forget
// perdido, conexão do Prisma largada. `app.stop()` para de aceitar conexões, deixa
// as requisições em andamento terminarem e dispara o onStop (que faz o
// prisma.$disconnect, ver build-app.ts) — tudo dentro do terminationGracePeriod.
let shuttingDown = false;
const shutdown = async (signal: string) => {
  if (shuttingDown) return; // segundo sinal não atropela o encerramento em curso
  shuttingDown = true;
  console.log(`\n${signal} recebido — encerrando graciosamente...`);
  await app.stop();
  process.exit(0);
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

/**
 * Local development database: PGlite (embedded Postgres) stored in ./.pglite,
 * served over the Postgres protocol on 127.0.0.1:5433.
 *
 * Runs in its own terminal, apart from `next dev`, so restarting the app never
 * interrupts the database mid-write (which can corrupt it). Stop it with Ctrl+C:
 * that closes the database cleanly.
 */
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const DATA_DIR = process.env.PGLITE_DIR ?? "./.pglite";
const PORT = Number(process.env.PGLITE_PORT ?? 5433);

async function main() {
  const db = await PGlite.create(DATA_DIR);
  const server = new PGLiteSocketServer({
    db,
    port: PORT,
    host: "127.0.0.1",
    // The app, drizzle-kit and scripts can all be connected at once; queries are queued.
    maxConnections: 20,
  });
  await server.start();
  console.log(`Database ready on postgres://postgres@127.0.0.1:${PORT}/postgres (data in ${DATA_DIR}).`);
  console.log("Press Ctrl+C to stop it cleanly.");

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`\n${signal}: closing the database…`);
    await server.stop();
    await db.close();
    console.log("Closed.");
    process.exit(0);
  };
  process.on("SIGINT", () => void stop("SIGINT"));
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGHUP", () => void stop("SIGHUP"));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

import { runMigrations } from "@repo/database";
import { loadConfig } from "./config";
import { createServer } from "./server";

const config = loadConfig(process.env);

runMigrations()
  .then(async () => {
    console.log("Migrations complete.");
    const { server, matchEngine, soloEngine, warmUp } = createServer({ config });
    await Promise.all([
      warmUp(),
      matchEngine.restore(),
      soloEngine.restore(),
    ]);
    server.listen(config.port, () => {
      console.log(`api running on ${config.port}`);
    });
  })
  .catch((error) => {
    console.error("Migration failed:", error);
    process.exit(1);
  });


import "dotenv/config";
import { createServer } from "http";
import { createApp } from "./app";

async function startServer() {
  const server = createServer();
  const app = await createApp(server);
  server.on("request", app);
  server.on("error", error => {
    console.error("[Server] Failed to listen:", error);
    process.exitCode = 1;
  });
  const port = Number(process.env.PORT || "3000");
  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);

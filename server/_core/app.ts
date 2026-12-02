import express from "express";
import type { Express, Request, Response } from "express";
import type { Server } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { registerOAuthRoutes } from "./oauth";
import { assertRuntimeEnvironment, ENV } from "./env";
import { checkDatabase } from "../db";

export function createApiApp(): Express {
  if (ENV.isProduction) {
    assertRuntimeEnvironment();
  }

  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "1mb", extended: true }));
  app.get("/api/health", (_req: Request, res: Response) => {
    res.status(200).json({ status: "ok" });
  });
  app.get("/api/ready", async (_req: Request, res: Response) => {
    try {
      await checkDatabase();
      res.status(200).json({ status: "ready" });
    } catch (error) {
      console.error("[Health] Readiness check failed:", error);
      res.status(503).json({ status: "unavailable" });
    }
  });
  registerOAuthRoutes(app);
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  return app;
}

export async function createApp(server?: Server): Promise<Express> {
  const app = createApiApp();
  if (ENV.isProduction) {
    const { serveStatic } = await import("./vite");
    serveStatic(app);
  } else if (server) {
    const { setupVite } = await import("./vite");
    await setupVite(app, server);
  }
  return app;
}

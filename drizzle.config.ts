import { defineConfig } from "drizzle-kit";

const connectionString = process.env.DATABASE_URL;
const isGenerateCommand = process.argv.includes("generate");
if (!connectionString && !isGenerateCommand) {
  throw new Error("DATABASE_URL is required to run drizzle commands");
}

export default defineConfig({
  schema: "./drizzle/schema.ts",
  out: "./drizzle",
  dialect: "mysql",
  dbCredentials: {
    url: connectionString ?? "",
  },
});

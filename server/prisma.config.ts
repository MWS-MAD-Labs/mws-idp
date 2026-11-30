import { config } from "dotenv";
import { defineConfig, env } from "prisma/config";

config({ path: "src/.env" });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL_DOCKER?.trim() || env("DATABASE_URL"),
  },
});

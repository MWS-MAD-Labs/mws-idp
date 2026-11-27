import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { envValue, isProduction, requiredEnv } from "./env";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function createPrismaClient(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString:
      envValue("DATABASE_URL_DOCKER") ?? requiredEnv("DATABASE_URL"),
  });

  return new PrismaClient({
    adapter,
    log: isProduction() ? ["error"] : ["warn", "error"],
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (!isProduction()) globalForPrisma.prisma = prisma;

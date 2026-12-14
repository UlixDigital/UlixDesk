import { PrismaClient } from "@prisma/client";
import { withUtcTimeZone } from "@/lib/database-url";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function prismaClient() {
  const url = process.env.DATABASE_URL;
  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    ...(url ? { datasources: { db: { url: withUtcTimeZone(url) } } } : {}),
  });
}

export const prisma = globalForPrisma.prisma ?? prismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

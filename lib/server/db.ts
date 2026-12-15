import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getConfig } from "./config";

export type DataStore = "owner" | "demo";
export type Db = PrismaClient;

type Clients = Partial<Record<DataStore, PrismaClient>>;
const globalForDb = globalThis as typeof globalThis & { __vantageDb?: Clients };
const clients: Clients = (globalForDb.__vantageDb ??= {});

function connectionString(store: DataStore): string {
  const config = getConfig();
  if (store === "demo") {
    if (!config.DEMO_DATABASE_URL) throw new Error("Demo database is not configured");
    return config.DEMO_DATABASE_URL;
  }
  // In public demo mode the owner database is never opened, even by mistake (VA-N02).
  if (config.DEMO_MODE) throw new Error("Owner database is disabled in demo mode");
  if (!config.DATABASE_URL) throw new Error("Owner database is not configured");
  return config.DATABASE_URL;
}

/**
 * Returns the Prisma client for one physical database. Owner and demo data live in
 * separate PostgreSQL databases, so a demo request cannot address owner rows at all.
 */
export function getDb(store: DataStore): PrismaClient {
  let client = clients[store];
  if (!client) {
    const adapter = new PrismaPg({ connectionString: connectionString(store), max: 10 });
    client = new PrismaClient({ adapter });
    clients[store] = client;
  }
  return client;
}

export function isDemoAvailable(): boolean {
  return Boolean(getConfig().DEMO_DATABASE_URL);
}

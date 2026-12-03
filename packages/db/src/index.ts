import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";

export * from "./generated/prisma/client.js";

export interface DatabaseOptions {
  connectionString: string;
  /** Pool size per process. Keep (instances × max) under the database's connection limit. */
  max?: number;
}

/** Constructor options for PrismaClient over node-postgres (the API's PrismaService extends PrismaClient). */
export function prismaOptions({ connectionString, max = 10 }: DatabaseOptions) {
  return {
    adapter: new PrismaPg({
      connectionString,
      max,
      // node-postgres closes idle connections after 10 s by default, so at low traffic most requests
      // paid a new connection (socket + auth, ~20–60 ms on Cloud SQL). Keep them for 5 minutes.
      idleTimeoutMillis: 300_000,
      keepAlive: true,
    }),
  };
}

/** A standalone client for scripts and tests. */
export function createPrismaClient(options: DatabaseOptions) {
  return new PrismaClient(prismaOptions(options));
}

import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

type Sql = ReturnType<typeof postgres>;

const globalForDb = globalThis as unknown as {
  __vedaSql?: Sql;
  __vedaDb?: PostgresJsDatabase<typeof schema>;
};

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbExecutor = Db | Tx;

export const getDb = (): Db => {
  if (globalForDb.__vedaDb) return globalForDb.__vedaDb;

  const sql = postgres(getEnv().DATABASE_URL, {
    max: 5,
    prepare: false,
    idle_timeout: 20,
    connect_timeout: 10,
  });

  globalForDb.__vedaSql = sql;
  const db = drizzle(sql, { schema });
  globalForDb.__vedaDb = db;
  return db;
};

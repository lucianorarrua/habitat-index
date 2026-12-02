import { connect, migrate } from "@habitat/db";
import { testDatabaseUrl } from "./env.ts";

/** Applies the migrations once on the PostGIS of docker-compose's `test` profile. */
export default async function setup() {
  const { db, close } = connect(testDatabaseUrl());
  try {
    await migrate(db);
  } finally {
    await close();
  }
}

import "server-only";

import { prisma } from "@/lib/db";
import { pgAddColumn } from "@/lib/stores/sql-schema";

let ready: Promise<void> | null = null;

async function migrateCustomerAuthSchema(): Promise<void> {
  await pgAddColumn("users", "customerPasswordSet", "BOOLEAN NOT NULL DEFAULT false");
  await prisma.$executeRawUnsafe(`
    UPDATE users
    SET "customerPasswordSet" = true
    WHERE role <> 'CUSTOMER'
      AND "customerPasswordSet" = false
  `);
}

export async function ensureCustomerAuthSchema(): Promise<void> {
  if (!ready) {
    ready = migrateCustomerAuthSchema().catch((error: unknown) => {
      ready = null;
      throw error;
    });
  }
  await ready;
}

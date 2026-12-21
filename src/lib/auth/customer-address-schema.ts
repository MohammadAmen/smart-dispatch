import "server-only";

import { prisma } from "@/lib/db";

let ready: Promise<void> | null = null;

async function migrateCustomerAddressSchema(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS customer_addresses (
      id VARCHAR(36) PRIMARY KEY,
      "userId" VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label VARCHAR(40) NOT NULL,
      street VARCHAR(180) NOT NULL,
      apartment VARCHAR(80) NOT NULL DEFAULT '',
      notes VARCHAR(240) NOT NULL DEFAULT '',
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      "lastUsedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS customer_addresses_user_last_used_idx
    ON customer_addresses ("userId", "lastUsedAt" DESC)
  `);
}

export async function ensureCustomerAddressSchema(): Promise<void> {
  if (!ready) {
    ready = migrateCustomerAddressSchema().catch((error: unknown) => {
      ready = null;
      throw error;
    });
  }
  await ready;
}

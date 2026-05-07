/**
 * Push our active products into Stripe and cache the Price IDs on the
 * products table. Run: bun run stripe:sync
 */
import { config } from "dotenv";

config({ path: ".env.local" });

import { syncActiveProductsToStripe } from "@/lib/payments/sync";

async function main() {
  console.log("Syncing active products to Stripe...");
  const { created, skipped } = await syncActiveProductsToStripe();
  console.log(`  created: ${created}`);
  console.log(`  skipped: ${skipped}`);
  console.log("Done.");
}

main().catch((err) => {
  console.error("Sync failed:", err);
  process.exit(1);
});

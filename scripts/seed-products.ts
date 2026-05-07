/**
 * Idempotent seed script for the products table.
 * Run: bun run db:seed:products
 *
 * Uses ON CONFLICT (slug) DO UPDATE so re-running updates existing rows
 * rather than erroring or duplicating.
 */
import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";

config({ path: ".env.local" });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}
const sql = neon(databaseUrl);

const products = [
  {
    slug: "t-shirt",
    name: "Classic T-Shirt",
    description:
      "A comfortable, everyday cotton t-shirt. Pre-shrunk and true to size.",
    priceCents: 2499,
  },
  {
    slug: "mug",
    name: "Ceramic Mug",
    description: "A sturdy 12 oz ceramic mug. Dishwasher and microwave safe.",
    priceCents: 1499,
  },
  {
    slug: "sticker-pack",
    name: "Sticker Pack",
    description:
      "A set of 6 die-cut vinyl stickers. Waterproof and UV-resistant.",
    priceCents: 899,
  },
  {
    slug: "hoodie",
    name: "Pullover Hoodie",
    description:
      "A heavyweight pullover hoodie with a kangaroo pocket. Warm and cozy.",
    priceCents: 5999,
  },
  {
    slug: "hat",
    name: "Snapback Hat",
    description:
      "An adjustable snapback cap with an embroidered logo. One size fits most.",
    priceCents: 2199,
  },
  {
    slug: "tote-bag",
    name: "Canvas Tote Bag",
    description:
      "A durable canvas tote with reinforced handles. Perfect for groceries or everyday carry.",
    priceCents: 1899,
  },
];

async function seed() {
  console.log("Seeding products...");

  for (const product of products) {
    const imageUrl = `https://picsum.photos/seed/${product.slug}/600/600`;

    await sql`
      INSERT INTO products (slug, name, description, image_url, price_cents, currency, is_active)
      VALUES (
        ${product.slug},
        ${product.name},
        ${product.description},
        ${imageUrl},
        ${product.priceCents},
        'usd',
        true
      )
      ON CONFLICT (slug) DO UPDATE SET
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        image_url = EXCLUDED.image_url,
        price_cents = EXCLUDED.price_cents,
        updated_at = now()
    `;

    console.log(
      `  ${product.name} ($${(product.priceCents / 100).toFixed(2)})`,
    );
  }

  console.log(`\nDone — ${products.length} products seeded.`);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});

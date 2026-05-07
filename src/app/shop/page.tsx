import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { ProductCard } from "./product-card";

export const dynamic = "force-dynamic";

export default async function ShopPage() {
  const products = await db
    .select()
    .from(schema.products)
    .where(eq(schema.products.isActive, true))
    .orderBy(schema.products.name);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
      <header className="mb-8">
        <h1 className="font-heading font-semibold text-3xl">Shop</h1>
        <p className="mt-2 text-muted-foreground text-sm">
          Browse our collection of products.
        </p>
      </header>

      {products.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => (
            <ProductCard
              key={product.id}
              slug={product.slug}
              name={product.name}
              description={product.description}
              imageUrl={product.imageUrl}
              priceCents={product.priceCents}
            />
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          No products available at the moment.
        </p>
      )}
    </main>
  );
}

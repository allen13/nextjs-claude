import { and, eq } from "drizzle-orm";
import Image from "next/image";
import { notFound } from "next/navigation";
import { db, schema } from "@/lib/db";
import { AddToCartButton } from "./add-to-cart-button";

export const dynamic = "force-dynamic";

type ProductDetailPageProps = {
  params: Promise<{ slug: string }>;
};

function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export default async function ProductDetailPage({
  params,
}: ProductDetailPageProps) {
  const { slug } = await params;

  // Server-side fetch via Drizzle (admin DATABASE_URL). RLS on products
  // mirrors the same `is_active` predicate so this stays consistent
  // with the anonymous-reads convention from src/lib/db/CLAUDE.md.
  const [product] = await db
    .select()
    .from(schema.products)
    .where(
      and(eq(schema.products.slug, slug), eq(schema.products.isActive, true)),
    )
    .limit(1);

  if (!product) {
    notFound();
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
        <div className="relative aspect-square overflow-hidden rounded-lg border border-border/60 bg-muted">
          {product.imageUrl ? (
            <Image
              src={product.imageUrl}
              alt={product.name}
              fill
              priority
              sizes="(min-width: 768px) 50vw, 100vw"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-muted-foreground text-sm">
              No image
            </div>
          )}
        </div>

        <div className="flex flex-col">
          <h1 className="font-heading font-semibold text-3xl">
            {product.name}
          </h1>
          <p className="mt-2 font-semibold text-2xl">
            {formatPrice(product.priceCents)}
          </p>
          {product.description && (
            <p className="mt-6 text-muted-foreground text-sm leading-relaxed">
              {product.description}
            </p>
          )}

          <div className="mt-8">
            <AddToCartButton
              productId={product.id}
              productName={product.name}
            />
          </div>
        </div>
      </div>
    </main>
  );
}

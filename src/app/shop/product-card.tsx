import Image from "next/image";
import Link from "next/link";

type ProductCardProps = {
  slug: string;
  name: string;
  description: string;
  imageUrl: string | null;
  priceCents: number;
};

function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function ProductCard({
  slug,
  name,
  description,
  imageUrl,
  priceCents,
}: ProductCardProps) {
  return (
    <Link
      href={`/shop/${slug}`}
      className="group block overflow-hidden rounded-lg border border-border/60 bg-card transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <div className="relative aspect-square overflow-hidden bg-muted">
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt={name}
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground text-sm">
            No image
          </div>
        )}
      </div>
      <div className="p-4">
        <h3 className="font-medium text-sm">{name}</h3>
        <p className="mt-1 line-clamp-2 text-muted-foreground text-xs">
          {description}
        </p>
        <p className="mt-2 font-semibold text-base">
          {formatPrice(priceCents)}
        </p>
      </div>
    </Link>
  );
}

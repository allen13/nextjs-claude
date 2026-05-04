import { ArrowRight, Sparkles } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

const highlights = [
  {
    title: "Fast by default",
    description: "Built on Next.js App Router and React Server Components.",
  },
  {
    title: "Beautifully themed",
    description: "shadcn/ui components, Tailwind v4, and OKLCH tokens.",
  },
  {
    title: "Ready to ship",
    description: "Biome, TypeScript strict, and a clean dev loop.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-20 sm:px-6">
      <section className="flex flex-col items-start gap-6">
        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
          <Sparkles className="size-3" />
          New — shadcn/ui is wired up
        </span>
        <h1 className="font-heading text-5xl font-semibold tracking-tight sm:text-6xl">
          A starter you can grow into.
        </h1>
        <p className="max-w-2xl text-lg text-muted-foreground">
          Next.js 16, React 19, Tailwind v4, and shadcn — all set up and out of
          your way. Edit a page, add a component, ship it.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/services" className={buttonVariants()}>
            Explore services
            <ArrowRight />
          </Link>
          <Link
            href="/about"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            About us
          </Link>
        </div>
      </section>

      <section className="mt-16 grid gap-4 sm:grid-cols-3">
        {highlights.map((item) => (
          <Card key={item.title}>
            <CardHeader>
              <CardTitle>{item.title}</CardTitle>
              <CardDescription>{item.description}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </section>
    </main>
  );
}

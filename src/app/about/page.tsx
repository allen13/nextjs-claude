import type { Metadata } from "next";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "About — Acme",
  description: "Learn what Acme does and who's behind it.",
};

export default function AboutPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-16 sm:px-6">
      <div className="space-y-3">
        <p className="text-sm font-medium text-muted-foreground">About</p>
        <h1 className="font-heading text-4xl font-semibold tracking-tight">
          We build delightful software.
        </h1>
        <p className="max-w-2xl text-base text-muted-foreground">
          Acme is a small team obsessed with details. We design and ship
          products that feel inevitable — fast, focused, and quiet about it.
        </p>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-3">
        {[
          {
            title: "Founded",
            value: "2021",
            blurb: "Started in a garage. Still acts like it.",
          },
          {
            title: "Team",
            value: "12 humans",
            blurb: "Engineers, designers, writers — all builders.",
          },
          {
            title: "Customers",
            value: "4,200+",
            blurb: "From indie devs to Fortune 500.",
          },
        ].map((stat) => (
          <Card key={stat.title}>
            <CardHeader>
              <CardDescription>{stat.title}</CardDescription>
              <CardTitle className="text-2xl">{stat.value}</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground">
              {stat.blurb}
            </CardContent>
          </Card>
        ))}
      </div>
    </main>
  );
}

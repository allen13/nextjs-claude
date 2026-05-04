import { Code2, PenTool, Rocket, Wrench } from "lucide-react";
import type { Metadata } from "next";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Services — Acme",
  description: "What we offer.",
};

const services = [
  {
    icon: PenTool,
    title: "Product design",
    description:
      "From rough sketch to pixel-perfect screens. We design products people want to use twice.",
  },
  {
    icon: Code2,
    title: "Engineering",
    description:
      "TypeScript, Next.js, and a healthy distrust of magic. We ship code we'd be glad to inherit.",
  },
  {
    icon: Rocket,
    title: "Launch support",
    description:
      "Marketing sites, onboarding flows, analytics — everything you need to reach the runway.",
  },
  {
    icon: Wrench,
    title: "Maintenance",
    description:
      "Hand-off doesn't mean goodbye. We stick around for the boring, important parts.",
  },
];

export default function ServicesPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-16 sm:px-6">
      <div className="space-y-3">
        <p className="text-sm font-medium text-muted-foreground">Services</p>
        <h1 className="font-heading text-4xl font-semibold tracking-tight">
          What we do.
        </h1>
        <p className="max-w-2xl text-base text-muted-foreground">
          Four practices, one team. Mix and match to suit the work.
        </p>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {services.map((service) => (
          <Card key={service.title}>
            <CardHeader>
              <service.icon className="size-5 text-primary" />
              <CardTitle>{service.title}</CardTitle>
              <CardDescription>{service.description}</CardDescription>
            </CardHeader>
            <CardContent />
          </Card>
        ))}
      </div>
    </main>
  );
}

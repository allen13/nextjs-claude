import { Mail, MapPin, Phone } from "lucide-react";
import type { Metadata } from "next";

import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

export const metadata: Metadata = {
  title: "Contact — Acme",
  description: "Get in touch.",
};

const channels = [
  {
    icon: Mail,
    label: "Email",
    value: "hello@acme.dev",
    href: "mailto:hello@acme.dev",
  },
  {
    icon: Phone,
    label: "Phone",
    value: "+1 (555) 010-2024",
    href: "tel:+15550102024",
  },
  {
    icon: MapPin,
    label: "Office",
    value: "1 Market St, San Francisco",
    href: "https://maps.google.com/?q=1+Market+St+San+Francisco",
  },
];

export default function ContactPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6">
      <div className="space-y-3">
        <p className="text-sm font-medium text-muted-foreground">Contact</p>
        <h1 className="font-heading text-4xl font-semibold tracking-tight">
          Say hi.
        </h1>
        <p className="text-base text-muted-foreground">
          We read every message. Pick your favorite channel.
        </p>
      </div>

      <Card className="mt-10">
        <CardHeader>
          <CardTitle>Reach us directly</CardTitle>
          <CardDescription>
            Replies usually land within one business day.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {channels.map((channel, idx) => (
            <div key={channel.label}>
              {idx > 0 && <Separator className="mb-4" />}
              <a
                href={channel.href}
                className="flex items-center gap-3 text-sm hover:text-primary"
              >
                <span className="flex size-9 items-center justify-center rounded-md bg-muted">
                  <channel.icon className="size-4" />
                </span>
                <span className="flex flex-col">
                  <span className="text-muted-foreground">{channel.label}</span>
                  <span className="font-medium text-foreground">
                    {channel.value}
                  </span>
                </span>
              </a>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="mt-6 flex justify-end">
        <a href="mailto:hello@acme.dev" className={buttonVariants()}>
          Send an email
        </a>
      </div>
    </main>
  );
}

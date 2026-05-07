import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { Navbar } from "@/components/navbar";
import { NeonAuthProvider } from "@/components/providers/neon-auth-provider";
import { CartProvider } from "@/lib/cart/client";
import { getCart } from "@/lib/cart/server";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Acme",
  description: "A Next.js + shadcn/ui starter.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Read the cart cookie once on the server so the navbar badge is
  // accurate on the very first paint without a client round-trip.
  const cart = await getCart();
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <NeonAuthProvider>
          <CartProvider initialItemCount={cart.itemCount}>
            <Navbar />
            {children}
          </CartProvider>
        </NeonAuthProvider>
      </body>
    </html>
  );
}

"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { startCheckout } from "./checkout-action";

/**
 * Wires the "Checkout" button to the Phase 3 server action that creates
 * a Stripe Checkout session. The action requires sign-in; if the user
 * is anonymous it redirects to /auth/sign-in?redirectTo=/cart.
 */
export function CheckoutButton() {
  const [pending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      await startCheckout();
    });
  }

  return (
    <Button type="button" size="lg" disabled={pending} onClick={handleClick}>
      {pending ? "Redirecting…" : "Checkout"}
    </Button>
  );
}

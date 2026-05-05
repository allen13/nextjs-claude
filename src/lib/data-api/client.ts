"use client";

import {
  fetchWithToken,
  NeonPostgrestClient,
} from "@neondatabase/postgrest-js";
import { authClient } from "@/lib/auth/client";

const dataApiUrl = process.env.NEXT_PUBLIC_NEON_DATA_API_URL;

if (!dataApiUrl) {
  throw new Error("NEXT_PUBLIC_NEON_DATA_API_URL is not set");
}

const getAccessToken = async (): Promise<string | null> => {
  const { data } = await authClient.token();
  return data?.token ?? null;
};

export const dataApi = new NeonPostgrestClient({
  dataApiUrl,
  options: {
    global: {
      fetch: fetchWithToken(getAccessToken),
    },
  },
});

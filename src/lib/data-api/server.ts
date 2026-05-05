import "server-only";

import {
  fetchWithToken,
  NeonPostgrestClient,
} from "@neondatabase/postgrest-js";
import { auth } from "@/lib/auth/server";

if (!process.env.NEON_DATA_API_URL) {
  throw new Error("NEON_DATA_API_URL is not set");
}

const dataApiUrl = process.env.NEON_DATA_API_URL;

const getAccessToken = async (): Promise<string | null> => {
  const { data } = await auth.token();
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

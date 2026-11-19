import { createPublicApiClient } from "./publicApiClient";

export const DATA_REVALIDATE_SECONDS = 86_400;

export const serverApi = createPublicApiClient({
  baseUrl:
    process.env.API_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_HOST ||
    "http://localhost:3001",
  internalToken: process.env.INTERNAL_API_TOKEN,
  revalidateSeconds: DATA_REVALIDATE_SECONDS,
  fetch: (url, init) => fetch(url, init),
});

import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import type { Client } from "./session";

/** Imports CSV text into an account through the real preview and commit endpoints. */
export async function importCsv(client: Client, accountId: string, csv: string) {
  const file = { name: "statement.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") };
  const preview = await client.api.post("/api/import/preview", {
    headers: { "x-csrf-token": client.csrf },
    multipart: { file, accountId },
  });
  expect(preview.status()).toBe(200);
  const { mapping } = (await preview.json()) as { mapping: unknown };
  const commit = await client.api.post("/api/import/commit", {
    headers: { "x-csrf-token": client.csrf },
    multipart: {
      file,
      accountId,
      mapping: JSON.stringify(mapping),
      idempotencyKey: randomUUID(),
    },
  });
  expect(commit.status()).toBe(201);
  return (await commit.json()) as { batchId: string; counts: { inserted: number } };
}

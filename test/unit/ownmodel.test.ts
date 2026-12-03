// F-OWN-MODEL: a person's own base URL is on the public internet over https, never this server's network.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { proposed } from "../../server/usermodel.ts";

describe("F-OWN-MODEL: where their own model may be", () => {
  test("only https, and never a private address", async () => {
    for (const [url, why] of [
      ["http://openrouter.ai/api/v1", /https/],
      ["https://localhost/v1", /private/],
      ["https://10.0.0.1/v1", /private/],
      ["https://127.0.0.1:11434/v1", /private|ports/],
      ["https://169.254.169.254/latest", /private/],
      ["not a url", /web address/],
    ] as const)
      await assert.rejects(proposed("u", { baseUrl: url, model: "m", apiKey: "k" }), why, url);
  });
  test("a public https address is fine", async () => {
    const m = await proposed("u", { protocol: "anthropic", baseUrl: "https://1.1.1.1/v1/", model: "m", apiKey: " k " });
    assert.deepEqual(m, { protocol: "anthropic", baseUrl: "https://1.1.1.1/v1", model: "m", apiKey: "k" });
  });
});

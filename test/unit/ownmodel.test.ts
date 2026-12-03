// F-OWN-MODEL: a person's own base URL is on the public internet over https, never this server's network.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { proposed } from "../../server/usermodel.ts";

describe("F-OWN-MODEL: where their own model may be", () => {
  test("never a private address, on any port", async () => {
    for (const [url, why] of [
      ["https://localhost/v1", /private/],
      ["https://10.0.0.1/v1", /private/],
      ["https://127.0.0.1:11434/v1", /private/],
      ["http://10.0.0.1:8080/v1", /private/],
      ["https://me@1.1.1.1/v1", /username/],
      ["https://169.254.169.254/latest", /private/],
      ["not a url", /web address/],
    ] as const)
      await assert.rejects(proposed("u", { baseUrl: url, model: "m", apiKey: "k" }), why, url);
  });
  test("any public address is fine, http or https, on any port, with or without a key; listing needs no model", async () => {
    assert.equal((await proposed("u", { baseUrl: "http://1.1.1.1:4000/v1", model: "whatever/you-like:free" })).baseUrl, "http://1.1.1.1:4000/v1");
    assert.equal((await proposed("u", { baseUrl: "https://1.1.1.1/v1", model: "m" })).apiKey, "");
    assert.equal((await proposed("u", { baseUrl: "https://1.1.1.1/v1" }, false)).model, "");
    const m = await proposed("u", { protocol: "anthropic", baseUrl: "https://1.1.1.1/v1/", model: "m", apiKey: " k " });
    assert.deepEqual(m, { protocol: "anthropic", baseUrl: "https://1.1.1.1/v1", model: "m", apiKey: "k" });
  });
});

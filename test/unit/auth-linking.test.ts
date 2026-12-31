// Signing in with Google as someone who already has an account by email joins the two, though Saseo's email sign-ups
// never confirm their address (the user, 2026-12-30: "Join them anyway").
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.LIBRARIAN_DATA = mkdtempSync(path.join(tmpdir(), "saseo-auth-"));
process.env.BETTER_AUTH_SECRET = "test-secret-test-secret-test-secret-0000";
const { options } = await import("../../server/auth.ts");

test("Google and GitHub are trusted to join an account whose email was never confirmed", () => {
  const linking = options().account?.accountLinking;
  assert.equal(linking?.enabled, true);
  assert.deepEqual(linking?.trustedProviders, ["google", "github"]);
  assert.equal(linking?.requireLocalEmailVerified, false);
});

test("sign-in errors come back to Saseo's sign-in page, not better-auth's own", () => {
  assert.match(options().onAPIError?.errorURL ?? "", /\/signin$/);
});

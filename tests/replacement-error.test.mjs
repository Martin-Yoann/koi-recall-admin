import assert from "node:assert/strict";
import { test } from "node:test";
import { replacementErrorMessage } from "../src/lib/replacement-error.ts";

test("validation errors explain how to correct input without exposing server values", () => {
  const message = replacementErrorMessage(422, "private-address secret-token");
  assert.match(message, /required fields/);
  assert.match(message, /10 characters/);
  assert.doesNotMatch(message, /private-address|secret-token|server could not/);
});
test("server failures remain server failures with safe diagnostics", () => {
  assert.match(
    replacementErrorMessage(500, "private-address"),
    /server could not/,
  );
  assert.doesNotMatch(
    replacementErrorMessage(503, "secret-token"),
    /secret-token/,
  );
});
test("conflicts and permission errors retain their actionable explanation", () => {
  assert.equal(
    replacementErrorMessage(409, "Reload the changed case."),
    "Reload the changed case.",
  );
  assert.equal(
    replacementErrorMessage(403, "Permission required."),
    "Permission required.",
  );
});

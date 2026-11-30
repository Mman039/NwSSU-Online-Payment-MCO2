// ================================================================
// FILE: security.test.js
// Purpose: This file provides security.test behavior for the online payment system.
// The comments below explain the main functions and browser actions.
// ================================================================

// Tests the catalog and security helpers without calling the live database
// or payment provider, so these checks are safe to run during development.
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeOrder } = require("./catalog");
const {
    hashPassword,
    hashSessionToken,
    verifyPassword,
    verifyXenditWebhookToken
} = require("./security");

test("order totals use server-side prices and role-specific catalogs", () => {
    const studentOrder = normalizeOrder("student", [
        { id: "cor", quantity: 2 },
        { id: "test-booklet", quantity: 4 }
    ]);
    assert.equal(studentOrder.totalCents, 6000 + 1600);

});

test("order validation rejects unknown products and invalid quantities", () => {
    assert.throws(() => normalizeOrder("student", [{ id: "not-a-product", quantity: 1 }]));
    assert.throws(() => normalizeOrder("student", [{ id: "cor", quantity: 0 }]));
});

test("passwords are salted and verified without storing plain text", async () => {
    const password = "correct horse battery staple";
    const storedHash = await hashPassword(password);
    assert.notEqual(storedHash, password);
    assert.notEqual(await hashPassword(password), storedHash);
    assert.equal(await verifyPassword(password, storedHash), true);
    assert.equal(await verifyPassword("incorrect password", storedHash), false);
});

test("session token storage hashes the opaque token", () => {
    const token = "random-session-token";
    assert.notEqual(hashSessionToken(token), token);
    assert.equal(hashSessionToken(token).length, 64);
});

test("Xendit callback tokens are checked with constant-time comparison", () => {
    const webhookToken = "test-xendit-webhook-token";
    assert.equal(verifyXenditWebhookToken(webhookToken, webhookToken), true);
    assert.equal(verifyXenditWebhookToken("wrong-token", webhookToken), false);
});

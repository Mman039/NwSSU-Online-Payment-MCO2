// Security helpers for password storage, login sessions, and Xendit callbacks.
// Secrets and passwords are checked on the server and are never sent to pages.
const {
    createHash,
    randomBytes,
    scrypt: scryptCallback,
    timingSafeEqual
} = require("node:crypto");
const { promisify } = require("node:util");

const scrypt = promisify(scryptCallback);

async function hashPassword(password) {
    const salt = randomBytes(16);
    const key = await scrypt(password, salt, 64);
    return `${salt.toString("hex")}:${key.toString("hex")}`;
}

async function verifyPassword(password, storedHash) {
    const [saltHex, keyHex] = String(storedHash).split(":");
    if (!saltHex || !keyHex) return false;

    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(keyHex, "hex");
    const actual = await scrypt(password, salt, expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function createSessionToken() {
    return randomBytes(32).toString("base64url");
}

function hashSessionToken(token) {
    return createHash("sha256").update(token).digest("hex");
}

function verifyXenditWebhookToken(headerToken, webhookToken) {
    if (!headerToken || !webhookToken) return false;

    const suppliedBuffer = Buffer.from(headerToken);
    const expectedBuffer = Buffer.from(webhookToken);
    return suppliedBuffer.length === expectedBuffer.length &&
        timingSafeEqual(suppliedBuffer, expectedBuffer);
}

module.exports = {
    createSessionToken,
    hashPassword,
    hashSessionToken,
    verifyPassword,
    verifyXenditWebhookToken
};

import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decrypt, encrypt } from "@/lib/crypto";

const key = randomBytes(32);
const TOKEN = "eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiJ9.a-real-looking-token";

describe("token encryption (AES-256-GCM)", () => {
  it("round-trips, and the stored bytes don't contain the token", () => {
    const sealed = encrypt(TOKEN, key);
    expect(decrypt(sealed, key)).toBe(TOKEN);
    expect(sealed.toString("utf8")).not.toContain("a-real-looking-token");
  });

  it("uses a fresh IV, so the same token never encrypts the same way twice", () => {
    expect(encrypt(TOKEN, key).equals(encrypt(TOKEN, key))).toBe(false);
  });

  it("refuses a changed byte or the wrong key", () => {
    const sealed = encrypt(TOKEN, key);
    const tampered = Buffer.from(sealed);
    tampered[tampered.length - 1] = (tampered.at(-1) ?? 0) ^ 1;
    expect(() => decrypt(tampered, key)).toThrow();
    expect(() => decrypt(sealed, randomBytes(32))).toThrow();
  });
});

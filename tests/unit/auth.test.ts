import { describe, expect, it } from "vitest";

import {
  createEmailVerificationToken,
  createSessionToken,
  hashPassword,
  verifyEmailVerificationToken,
  verifyPassword,
  verifySessionToken,
} from "~/lib/auth/server";

describe("auth server helpers", () => {
  it("creates and verifies a session token", () => {
    const token = createSessionToken("user-123");
    expect(token).toContain("user-123.");
    expect(verifySessionToken(token)).toBe("user-123");
  });

  it("rejects a tampered session token", () => {
    const token = createSessionToken("user-123");
    expect(verifySessionToken(`${token}tampered`)).toBeNull();
    expect(verifySessionToken("not-a-token")).toBeNull();
  });

  it("hashes and verifies a password", async () => {
    const hash = await hashPassword("Secret123");
    expect(hash).not.toBe("Secret123");
    expect(await verifyPassword("Secret123", hash)).toBe(true);
    expect(await verifyPassword("Wrong123", hash)).toBe(false);
  });

  it("creates and verifies an email verification token", () => {
    const token = createEmailVerificationToken("Admin@Local.Test");
    const payload = verifyEmailVerificationToken(token);
    expect(payload?.email).toBe("admin@local.test");
    expect(verifyEmailVerificationToken(`${token}x`)).toBeNull();
  });
});

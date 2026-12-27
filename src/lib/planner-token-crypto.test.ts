import { describe, expect, it } from "vitest";
import {
  decodePlannerTokenKey,
  openPlannerToken,
  plannerTokenKeyStatus,
  sealPlannerToken,
} from "@/lib/planner-token-crypto";

const testKey = "ERERERERERERERERERERERERERERERERERERERERERE=";

describe("planner token encryption", () => {
  it("accepts base64 and hex 32-byte keys", () => {
    expect(decodePlannerTokenKey(testKey)?.length).toBe(32);
    expect(decodePlannerTokenKey("11".repeat(32))?.length).toBe(32);
    expect(decodePlannerTokenKey("not-a-key")).toBeNull();
    expect(plannerTokenKeyStatus()).toBe("ok");
  });

  it("round-trips a token and rejects tampering", () => {
    const sealed = sealPlannerToken("refresh-token-secret");
    expect(sealed.cipher).not.toContain("refresh-token-secret");
    expect(openPlannerToken(sealed.nonce, sealed.cipher)).toBe("refresh-token-secret");
    const tampered = `${sealed.cipher.slice(0, -2)}aa`;
    expect(openPlannerToken(sealed.nonce, tampered)).toBeNull();
    expect(openPlannerToken("aaaa", sealed.cipher)).toBeNull();
  });

  it("reports a missing key without throwing from the status helper", () => {
    const saved = process.env.PLANNER_TOKEN_ENCRYPTION_KEY;
    delete process.env.PLANNER_TOKEN_ENCRYPTION_KEY;
    expect(plannerTokenKeyStatus()).toBe("missing");
    process.env.PLANNER_TOKEN_ENCRYPTION_KEY = "short";
    expect(plannerTokenKeyStatus()).toBe("invalid");
    if (saved === undefined) delete process.env.PLANNER_TOKEN_ENCRYPTION_KEY;
    else process.env.PLANNER_TOKEN_ENCRYPTION_KEY = saved;
  });
});

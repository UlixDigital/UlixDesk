import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { decodePlannerTokenKey } from "@/lib/planner-token-key";

export { decodePlannerTokenKey, plannerTokenKeyStatus, type PlannerTokenKeyStatus } from "@/lib/planner-token-key";

function tokenKey() {
  const key = decodePlannerTokenKey(process.env.PLANNER_TOKEN_ENCRYPTION_KEY ?? "");
  if (!key) throw new Error("PLANNER_TOKEN_ENCRYPTION_KEY is missing or invalid.");
  return key;
}

export type SealedPlannerToken = { cipher: string; nonce: string };

/** AES-256-GCM with a random 12-byte IV. Ciphertext includes the auth tag. */
export function sealPlannerToken(plaintext: string): SealedPlannerToken {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", tokenKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    nonce: iv.toString("base64url"),
    cipher: Buffer.concat([encrypted, tag]).toString("base64url"),
  };
}

/** Null when the key is missing, invalid, different, or the sealed copy was altered. */
export function openPlannerToken(nonce: string, sealed: string): string | null {
  try {
    const iv = Buffer.from(nonce, "base64url");
    const payload = Buffer.from(sealed, "base64url");
    if (iv.length !== 12 || payload.length < 17) return null;
    const tag = payload.subarray(payload.length - 16);
    const data = payload.subarray(0, payload.length - 16);
    const decipher = createDecipheriv("aes-256-gcm", tokenKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

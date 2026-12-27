export type PlannerTokenKeyStatus = "ok" | "missing" | "invalid";

/**
 * `PLANNER_TOKEN_ENCRYPTION_KEY` is 32 bytes. Hex is 64 characters. Base64 is
 * the `openssl rand -base64 32` form, with or without the trailing `=`.
 */
export function decodePlannerTokenKey(raw: string): Buffer | null {
  const value = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(value)) {
    const key = Buffer.from(value, "hex");
    return key.length === 32 ? key : null;
  }
  if (!/^[A-Za-z0-9+/_-]{43}={0,1}$/.test(value)) return null;
  const encoding = value.includes("-") || value.includes("_") ? "base64url" : "base64";
  const key = Buffer.from(value, encoding);
  return key.length === 32 ? key : null;
}

export function plannerTokenKeyStatus(): PlannerTokenKeyStatus {
  const raw = process.env.PLANNER_TOKEN_ENCRYPTION_KEY;
  if (raw === undefined || raw.trim() === "") return "missing";
  return decodePlannerTokenKey(raw) ? "ok" : "invalid";
}

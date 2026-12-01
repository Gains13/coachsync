import { randomBytes } from "node:crypto";

// Blocks sign-in for clients managed without the app (~100 years).
export const NO_LOGIN_BAN = "876000h";

export function createTemporaryPassword() {
  const randomPart = Math.random().toString(36).slice(2, 10);
  const timePart = Date.now().toString(36).slice(-4);
  return `CoachSync-${randomPart}-${timePart}!`;
}

// A password nobody is ever shown, for clients without app access.
export function createUnusablePassword() {
  return randomBytes(24).toString("base64url") + "!aA1";
}

// Placeholder login email for clients without app access. The .invalid
// top-level domain is reserved (RFC 2606), so nothing can ever be sent to it.
export function placeholderEmail() {
  return `no-app-${randomBytes(6).toString("hex")}@clients.coachsync.invalid`;
}

export function isPlaceholderEmail(email) {
  return String(email || "").endsWith("@clients.coachsync.invalid");
}

export function slugClientId(fullName) {
  return (
    String(fullName || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "client"
  );
}

// Returns base, or base-2, base-3, ... whichever is free.
export async function uniqueClientId(adminClient, base) {
  const { data, error } = await adminClient
    .from("profiles")
    .select("client_id")
    .like("client_id", `${base}%`);

  if (error) throw new Error(error.message);

  const taken = new Set((data || []).map((row) => row.client_id));
  if (!taken.has(base)) return base;

  for (let suffix = 2; suffix < 1000; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }

  return `${base}-${randomBytes(3).toString("hex")}`;
}

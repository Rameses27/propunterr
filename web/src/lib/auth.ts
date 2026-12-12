import { createHash } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE = "fp_auth";

export function authToken(password: string): string {
  return createHash("sha256").update(`football-predictor:${password}`).digest("hex");
}

export function passwordRequired(): boolean {
  return Boolean(process.env.APP_PASSWORD?.trim());
}

export async function isAuthorized(): Promise<boolean> {
  const password = process.env.APP_PASSWORD?.trim();
  if (!password) return true;
  const jar = await cookies();
  return jar.get(COOKIE)?.value === authToken(password);
}

export const AUTH_COOKIE = COOKIE;

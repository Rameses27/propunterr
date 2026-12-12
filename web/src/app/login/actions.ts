"use server";

import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_COOKIE, authToken } from "@/lib/auth";

export async function login(formData: FormData) {
  const password = process.env.APP_PASSWORD?.trim() ?? "";
  const entered = String(formData.get("password") ?? "");
  const expected = Buffer.from(password);
  const given = Buffer.from(entered);
  const ok =
    !password ||
    (expected.length === given.length && timingSafeEqual(expected, given));

  if (!ok) redirect("/login?error=1");

  const jar = await cookies();
  jar.set(AUTH_COOKIE, authToken(password), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  redirect("/");
}

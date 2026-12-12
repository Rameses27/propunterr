import { cookies } from "next/headers";
import { AUTH_COOKIE } from "@/lib/auth";

export async function POST(request: Request) {
  const jar = await cookies();
  jar.delete(AUTH_COOKIE);
  return Response.redirect(new URL("/login", request.url), 303);
}

import { cookies } from "next/headers";

export async function POST(request: Request) {
  let demo = true;
  try {
    const body = (await request.json()) as { demo?: boolean };
    demo = body.demo !== false;
  } catch {
    // default to demo
  }
  const jar = await cookies();
  jar.set("fp_demo", demo ? "1" : "0", {
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return Response.json({ demo });
}

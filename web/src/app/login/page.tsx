import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/wensity/button";
import { Input } from "@/components/wensity/input";
import { isAuthorized, passwordRequired } from "@/lib/auth";
import { login } from "./actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await isAuthorized()) redirect("/");
  const { error } = await searchParams;
  const gated = passwordRequired();

  return (
    <main className="relative flex min-h-screen items-center justify-center px-4 py-16">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(600px_300px_at_50%_0%,rgba(200,241,53,0.13),transparent_65%)]" />
      <div className="relative w-full max-w-sm">
        <Link href="/login" className="mb-8 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-[#c8f135] text-lg font-black text-[#0a110e]">
            P
          </span>
          <span>
            <span className="block font-display text-lg font-semibold text-white">Punterr</span>
            <span className="block text-[11px] uppercase tracking-[0.18em] text-[#8fa79a]">
              Football model
            </span>
          </span>
        </Link>

        <div className="panel p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#c8f135]">
            {gated ? "Private matchday" : "Open matchday"}
          </p>
          <h1 className="mt-2 font-display text-2xl font-semibold text-white">
            {gated ? "Enter the password" : "Continue to the model"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#8fa79a]">
            {gated
              ? "This board is protected by APP_PASSWORD. The cookie keeps you signed in for 30 days."
              : "No APP_PASSWORD is configured, so the board is open. Set APP_PASSWORD in Netlify to lock it."}
          </p>

          <form action={login} className="mt-6 space-y-4">
            {gated && (
              <Input
                name="password"
                type="password"
                label="Password"
                placeholder="••••••••"
                autoFocus
                autoComplete="current-password"
                aria-invalid={error ? true : undefined}
                error={error ? "Wrong password. Try again." : undefined}
              />
            )}
            <Button type="submit" size="lg" className="w-full">
              {gated ? "Unlock board" : "Continue"}
            </Button>
          </form>
        </div>

        <p className="mt-6 text-center text-xs text-[#6f857a]">
          Model probabilities, not guarantees. Never stake money you can&apos;t afford to lose.
        </p>
      </div>
    </main>
  );
}

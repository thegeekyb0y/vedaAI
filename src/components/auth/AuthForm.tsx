"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LoaderCircle, Mail, Lock, User } from "lucide-react";
import { authClient } from "@/lib/auth-client";

interface AuthFormProps {
  mode: "sign-in" | "sign-up";
  googleEnabled: boolean;
}

export const AuthForm = ({ mode, googleEnabled }: AuthFormProps) => {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const isSignUp = mode === "sign-up";

  const set = (key: keyof typeof form, value: string) =>
    setForm((previous) => ({ ...previous, [key]: value }));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!form.email.trim() || !form.password) {
      setError("Email and password are required");
      return;
    }
    if (isSignUp && !form.name.trim()) {
      setError("Your name is required");
      return;
    }
    if (isSignUp && form.password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    setLoading(true);
    try {
      const result = isSignUp
        ? await authClient.signUp.email({
            name: form.name.trim(),
            email: form.email.trim(),
            password: form.password,
            callbackURL: "/assignments",
          })
        : await authClient.signIn.email({
            email: form.email.trim(),
            password: form.password,
            callbackURL: "/assignments",
          });

      if (result.error) {
        setError(result.error.message ?? "Authentication failed");
        return;
      }

      router.replace("/assignments");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Authentication failed",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: "/assignments",
      });
      if (result.error) {
        setError(result.error.message ?? "Google sign-in failed");
        setGoogleLoading(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed");
      setGoogleLoading(false);
    }
  };

  return (
    <div className="rounded-[32px] border border-white/70 bg-white/95 p-7 shadow-[0_24px_60px_rgba(17,17,17,0.12)] backdrop-blur sm:p-9">
      <div className="mb-7 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1d1d1d] text-[18px] font-bold text-white">
          V
        </div>
        <h1 className="text-[26px] font-semibold tracking-tight text-primary">
          {isSignUp ? "Create your workspace" : "Welcome back"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-secondary">
          {isSignUp
            ? "Start generating exam papers with a personal workspace and starter credits."
            : "Sign in to continue to your assignments."}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] leading-6 text-rose-800"
        >
          {error}
        </div>
      )}

      {googleEnabled && (
        <>
          <button
            type="button"
            onClick={() => void handleGoogle()}
            disabled={loading || googleLoading}
            className="flex h-12 w-full items-center justify-center gap-3 rounded-full border border-border-strong bg-white text-sm font-semibold text-primary transition-colors hover:bg-surface-subtle disabled:opacity-60"
          >
            {googleLoading ? (
              <LoaderCircle size={16} className="animate-spin" />
            ) : (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#4285F4] text-[11px] font-bold text-white">
                G
              </span>
            )}
            Continue with Google
          </button>

          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
              or
            </span>
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {isSignUp && (
          <label className="block space-y-1.5">
            <span className="text-[13px] font-semibold text-primary">
              Full name
            </span>
            <span className="relative block">
              <User
                size={16}
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                type="text"
                autoComplete="name"
                value={form.name}
                onChange={(event) => set("name", event.target.value)}
                placeholder="Ananya Sharma"
                className="h-12 w-full rounded-2xl border border-border bg-white pl-11 pr-4 text-sm text-primary outline-none transition-colors focus:border-primary"
              />
            </span>
          </label>
        )}

        <label className="block space-y-1.5">
          <span className="text-[13px] font-semibold text-primary">Email</span>
          <span className="relative block">
            <Mail
              size={16}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(event) => set("email", event.target.value)}
              placeholder="you@school.edu"
              className="h-12 w-full rounded-2xl border border-border bg-white pl-11 pr-4 text-sm text-primary outline-none transition-colors focus:border-primary"
            />
          </span>
        </label>

        <label className="block space-y-1.5">
          <span className="text-[13px] font-semibold text-primary">
            Password
          </span>
          <span className="relative block">
            <Lock
              size={16}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="password"
              autoComplete={isSignUp ? "new-password" : "current-password"}
              value={form.password}
              onChange={(event) => set("password", event.target.value)}
              placeholder={isSignUp ? "At least 8 characters" : "Your password"}
              className="h-12 w-full rounded-2xl border border-border bg-white pl-11 pr-4 text-sm text-primary outline-none transition-colors focus:border-primary"
            />
          </span>
        </label>

        <button
          type="submit"
          disabled={loading || googleLoading}
          className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#1d1d1d] text-sm font-semibold text-white transition-colors hover:bg-black disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <LoaderCircle size={16} className="animate-spin" />
          ) : (
            <>
              {isSignUp ? "Create workspace" : "Sign in"}
              <ArrowRight size={16} />
            </>
          )}
        </button>
      </form>

      <p className="mt-6 text-center text-[13px] text-secondary">
        {isSignUp ? "Already have an account?" : "New to VedaAI?"}{" "}
        <Link
          href={isSignUp ? "/sign-in" : "/sign-up"}
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          {isSignUp ? "Sign in" : "Create an account"}
        </Link>
      </p>

      {isSignUp && (
        <p className="mt-4 text-center text-[11px] leading-5 text-muted">
          A personal workspace and starter generation credits are created
          automatically.
        </p>
      )}
    </div>
  );
};

import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/AuthForm";
import { googleOAuthEnabled } from "@/lib/env";

export const metadata: Metadata = { title: "Sign in · VedaAI" };
export const dynamic = "force-dynamic";

export default function SignInPage() {
  return <AuthForm mode="sign-in" googleEnabled={googleOAuthEnabled()} />;
}

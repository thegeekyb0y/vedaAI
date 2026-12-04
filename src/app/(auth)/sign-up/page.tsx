import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/AuthForm";
import { googleOAuthEnabled } from "@/lib/env";

export const metadata: Metadata = { title: "Create account · VedaAI" };
export const dynamic = "force-dynamic";

export default function SignUpPage() {
  return <AuthForm mode="sign-up" googleEnabled={googleOAuthEnabled()} />;
}

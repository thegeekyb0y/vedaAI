import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getAuth().api.getSession({
    headers: await headers(),
  });

  if (session) {
    redirect("/assignments");
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f4f1ea] px-4 py-10">
      <div className="pointer-events-none absolute -left-24 top-[-10rem] h-[28rem] w-[28rem] rounded-full bg-orange/15 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 bottom-[-12rem] h-[32rem] w-[32rem] rounded-full bg-emerald-200/30 blur-3xl" />
      <div className="relative z-10 w-full max-w-md">
        <main>{children}</main>
      </div>
    </div>
  );
}

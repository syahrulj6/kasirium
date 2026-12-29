import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { DashboardShell } from "~/components/layout/dashboard-shell";
import { auth } from "~/server/auth/auth";
import { db } from "~/server/db";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user) {
    redirect("/login");
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { isActive: true, name: true, email: true },
  });

  if (!user?.isActive) {
    redirect("/login?error=inactive");
  }

  return (
    <DashboardShell user={{ name: user.name, email: user.email }}>
      {children}
    </DashboardShell>
  );
}

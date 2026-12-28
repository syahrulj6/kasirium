import type { ReactNode } from "react";

import { AuthLayout } from "~/modules/auth/components/auth-shell";

export default function AuthGroupLayout({ children }: { children: ReactNode }) {
  return <AuthLayout>{children}</AuthLayout>;
}

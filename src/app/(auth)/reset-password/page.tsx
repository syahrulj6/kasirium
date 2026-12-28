import { Suspense } from "react";

import ResetPasswordForm from "./reset-password-form";

export const metadata = { title: "Reset Password" };

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={<p className="text-sm text-muted-foreground">Memuat...</p>}
    >
      <ResetPasswordForm />
    </Suspense>
  );
}

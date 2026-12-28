import { Suspense } from "react";

import VerifyEmailContent from "./verify-email-content";

export const metadata = { title: "Verifikasi Email" };

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={<p className="text-sm text-muted-foreground">Memuat...</p>}
    >
      <VerifyEmailContent />
    </Suspense>
  );
}

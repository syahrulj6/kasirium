import { Suspense } from "react";

import VerifyMfaForm from "./verify-mfa-form";

export const metadata = { title: "Verifikasi Dua Faktor" };

export default function VerifyMfaPage() {
  return (
    <Suspense
      fallback={<p className="text-sm text-muted-foreground">Memuat...</p>}
    >
      <VerifyMfaForm />
    </Suspense>
  );
}

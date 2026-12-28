import { Suspense } from "react";

import LoginForm from "./login-form";

export const metadata = { title: "Masuk" };

export default function LoginPage() {
  return (
    <Suspense
      fallback={<p className="text-sm text-muted-foreground">Memuat...</p>}
    >
      <LoginForm />
    </Suspense>
  );
}

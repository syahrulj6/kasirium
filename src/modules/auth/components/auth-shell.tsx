import Link from "next/link";
import type { ReactNode } from "react";

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <Link href="/" className="text-2xl font-bold text-primary">
            Kasirium
          </Link>
          <p className="mt-1 text-sm text-muted-foreground">
            Point of Sale untuk UMKM hingga usaha menengah
          </p>
        </div>
        {children}
      </div>
    </main>
  );
}

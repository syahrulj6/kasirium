import Link from "next/link";
import type { ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-screen bg-muted/30 lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between bg-primary p-10 text-primary-foreground lg:flex">
        <Link href="/" className="text-2xl font-bold">
          Kasirium
        </Link>
        <div className="space-y-4">
          <h1 className="max-w-md text-3xl leading-tight font-semibold">
            Point of Sale modern untuk warung, kafe, dan toko Anda.
          </h1>
          <ul className="space-y-2 text-sm text-primary-foreground/90">
            {[
              "Kasir cepat dengan split payment & struk",
              "Stok per outlet dengan ledger mutasi",
              "Shift kasir, piutang, dan laporan real-time",
            ].map((item) => (
              <li key={item} className="flex items-center gap-2">
                <CheckCircle2 className="size-4" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-primary-foreground/70">
          © {new Date().getFullYear()} Kasirium
        </p>
      </div>

      <div className="flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md space-y-6">
          <div className="pt-6 text-center lg:hidden">
            <Link href="/" className="text-2xl font-bold text-primary">
              Kasirium
            </Link>
            <p className="mt-1 text-sm text-muted-foreground">
              Point of Sale untuk UMKM hingga usaha menengah
            </p>
          </div>
          {children}
        </div>
      </div>
    </main>
  );
}

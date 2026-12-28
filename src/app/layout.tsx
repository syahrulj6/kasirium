import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Toaster } from "sonner";

import { ThemeProvider } from "~/components/theme-provider";
import { TRPCProvider } from "~/trpc/react";
import "~/styles/globals.css";

export const metadata: Metadata = {
  title: {
    default: "Kasirium POS",
    template: "%s | Kasirium",
  },
  description:
    "Aplikasi Point of Sale modern untuk UMKM hingga usaha menengah: kasir, stok, shift, laporan, dan billing.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body className="font-sans antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <TRPCProvider>
            {children}
            <Toaster position="top-center" />
          </TRPCProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

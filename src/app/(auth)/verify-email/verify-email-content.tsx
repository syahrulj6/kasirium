"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";

export default function VerifyEmailPage() {
  const searchParams = useSearchParams();
  const status = searchParams.get("status") === "success" ? "success" : "error";

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {status === "success"
            ? "Email berhasil diverifikasi"
            : "Verifikasi email"}
        </CardTitle>
        <CardDescription>
          {status === "success"
            ? "Akun Anda sudah aktif dan siap digunakan untuk login."
            : "Klik link verifikasi yang kami kirim ke email Anda. Link yang kedaluwarsa dapat meminta ulang saat login."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {status === "error" && (
          <div className="mb-4 rounded-md border border-warning/50 bg-warning p-3 text-sm text-warning-foreground">
            Link verifikasi tidak valid atau sudah kedaluwarsa.
          </div>
        )}
        <Button asChild className="w-full">
          <Link href={status === "success" ? "/login?verified=1" : "/login"}>
            {status === "success" ? "Ke Halaman Login" : "Kembali ke Login"}
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

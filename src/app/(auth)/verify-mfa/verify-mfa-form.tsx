"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { authClient } from "~/server/auth/auth-client";

export default function VerifyMfaPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");
  const nextPath = nextParam?.startsWith("/") ? nextParam : "/dashboard";

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = useBackupCode
        ? await authClient.twoFactor.verifyBackupCode({ code: code.trim() })
        : await authClient.twoFactor.verifyTotp({ code: code.trim() });

      if (result.error) {
        setError(result.error.message ?? "Kode verifikasi tidak valid");
        return;
      }

      router.push(nextPath);
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Verifikasi Dua Faktor</CardTitle>
        <CardDescription>
          Masukkan kode 6 digit dari aplikasi authenticator atau backup code
          Anda.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error && (
          <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}
        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label htmlFor="code">
              {useBackupCode ? "Backup Code" : "Kode Authenticator"}
            </Label>
            <Input
              id="code"
              inputMode={useBackupCode ? "text" : "numeric"}
              autoComplete="one-time-code"
              placeholder={useBackupCode ? "Contoh: A1B2C3D4" : "123456"}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </div>
          <Button type="submit" className="w-full" disabled={loading || !code}>
            {loading ? "Memverifikasi..." : "Verifikasi"}
          </Button>
        </form>
        <div className="mt-4 flex flex-col gap-2 text-center text-sm">
          <button
            type="button"
            className="text-primary hover:underline"
            onClick={() => {
              setUseBackupCode((value) => !value);
              setCode("");
              setError(null);
            }}
          >
            {useBackupCode
              ? "Gunakan kode authenticator"
              : "Gunakan backup code"}
          </button>
          <Link href="/login" className="text-muted-foreground hover:underline">
            Kembali ke login
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

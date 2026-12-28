"use client";

import { useState } from "react";
import QRCode from "react-qr-code";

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
import { authClient, useSession } from "~/server/auth/auth-client";

type SetupState = {
  totpURI: string;
  backupCodes: string[];
};

export default function SecurityPage() {
  const { data: session, refetch } = useSession();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<SetupState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [enabledOverride, setEnabledOverride] = useState<boolean | null>(null);
  const sessionUser = session?.user as
    { twoFactorEnabled?: boolean } | undefined;
  const enabled = enabledOverride ?? Boolean(sessionUser?.twoFactorEnabled);

  const startSetup = async () => {
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const { data, error: enableError } = await authClient.twoFactor.enable({
        password,
      });
      if (enableError) {
        setError(enableError.message ?? "Gagal memulai setup MFA");
        return;
      }
      if (data && "totpURI" in data && data.totpURI) {
        setSetup({
          totpURI: data.totpURI,
          backupCodes: data.backupCodes ?? [],
        });
        setPassword("");
      }
    } finally {
      setLoading(false);
    }
  };

  const confirmSetup = async () => {
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const { error: verifyError } = await authClient.twoFactor.verifyTotp({
        code: code.trim(),
      });
      if (verifyError) {
        setError(verifyError.message ?? "Kode verifikasi tidak valid");
        return;
      }
      setEnabledOverride(true);
      setSetup(null);
      setCode("");
      setMessage("Autentikasi dua faktor berhasil diaktifkan.");
      await refetch();
    } finally {
      setLoading(false);
    }
  };

  const disableMfa = async () => {
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const { error: disableError } = await authClient.twoFactor.disable({
        password,
      });
      if (disableError) {
        setError(disableError.message ?? "Gagal menonaktifkan MFA");
        return;
      }
      setEnabledOverride(false);
      setPassword("");
      setMessage("Autentikasi dua faktor dinonaktifkan.");
      await refetch();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Keamanan Akun</h1>
        <p className="text-sm text-muted-foreground">
          Kelola autentikasi dua faktor (TOTP) untuk akun Anda.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Autentikasi Dua Faktor</CardTitle>
          <CardDescription>
            Status saat ini:{" "}
            <span className="font-medium">
              {enabled ? "Aktif" : "Nonaktif"}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}
          {message && (
            <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-700">
              {message}
            </div>
          )}

          {!enabled && !setup && (
            <div className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="enable-password">Password saat ini</Label>
                <Input
                  id="enable-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              <Button
                type="button"
                onClick={startSetup}
                disabled={loading || !password}
              >
                {loading ? "Memproses..." : "Aktifkan MFA"}
              </Button>
            </div>
          )}

          {setup && (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-sm font-medium">
                  1. Scan QR berikut di aplikasi authenticator
                </p>
                <div className="inline-flex rounded-lg bg-white p-3">
                  <QRCode value={setup.totpURI} size={180} />
                </div>
                <p className="text-xs break-all text-muted-foreground">
                  Atau masukkan URI manual: {setup.totpURI}
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium">
                  2. Simpan backup code berikut di tempat aman
                </p>
                <div className="grid grid-cols-2 gap-2 rounded-md border p-3 font-mono text-sm sm:grid-cols-4">
                  {setup.backupCodes.map((backupCode) => (
                    <span key={backupCode}>{backupCode}</span>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium">
                  3. Masukkan kode 6 digit untuk konfirmasi
                </p>
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                />
                <Button
                  type="button"
                  onClick={confirmSetup}
                  disabled={loading || code.length < 6}
                >
                  {loading ? "Memverifikasi..." : "Konfirmasi & Aktifkan"}
                </Button>
              </div>
            </div>
          )}

          {enabled && (
            <div className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="disable-password">Password saat ini</Label>
                <Input
                  id="disable-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              <Button
                type="button"
                variant="destructive"
                onClick={disableMfa}
                disabled={loading || !password}
              >
                {loading ? "Memproses..." : "Nonaktifkan MFA"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import { useState } from "react";
import QRCode from "react-qr-code";
import { toast } from "sonner";

import { PageHeader } from "~/components/app/page-header";
import { Badge } from "~/components/ui/badge";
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
import { api } from "~/trpc/react";

function describeDevice(userAgent: string | null) {
  if (!userAgent) return "Perangkat tidak dikenal";
  const ua = userAgent.toLowerCase();
  const browser = ua.includes("edg")
    ? "Edge"
    : ua.includes("chrome")
      ? "Chrome"
      : ua.includes("firefox")
        ? "Firefox"
        : ua.includes("safari")
          ? "Safari"
          : "Browser";
  const os = ua.includes("windows")
    ? "Windows"
    : ua.includes("mac")
      ? "macOS"
      : ua.includes("android")
        ? "Android"
        : ua.includes("iphone") || ua.includes("ipad")
          ? "iOS"
          : ua.includes("linux")
            ? "Linux"
            : "Perangkat";
  return `${browser} · ${os}`;
}

function SessionsCard() {
  const utils = api.useUtils();
  const sessions = api.auth.sessions.useQuery();
  const revoke = api.auth.revokeSession.useMutation({
    onSuccess: async () => {
      toast.success("Sesi berhasil dicabut");
      await utils.auth.sessions.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
  const revokeOthers = api.auth.revokeOtherSessions.useMutation({
    onSuccess: async (data) => {
      toast.success(`${data.revoked} sesi lain dicabut`);
      await utils.auth.sessions.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const otherCount =
    sessions.data?.filter((session) => !session.isCurrent).length ?? 0;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 space-y-0">
        <div>
          <CardTitle>Perangkat & Sesi</CardTitle>
          <CardDescription>
            Daftar sesi aktif akun Anda. Cabut sesi yang tidak dikenal.
          </CardDescription>
        </div>
        {otherCount > 0 && (
          <Button
            variant="outline"
            size="sm"
            disabled={revokeOthers.isPending}
            onClick={() => revokeOthers.mutate()}
          >
            Cabut semua sesi lain
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-2">
        {sessions.isLoading ? (
          <p className="text-sm text-muted-foreground">Memuat sesi...</p>
        ) : sessions.data?.length === 0 ? (
          <p className="text-sm text-muted-foreground">Tidak ada sesi aktif.</p>
        ) : (
          sessions.data?.map((session) => (
            <div
              key={session.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <p className="font-medium">
                    {describeDevice(session.userAgent)}
                  </p>
                  {session.isCurrent && <Badge>Perangkat ini</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">
                  IP {session.ipAddress ?? "-"} · terakhir aktif{" "}
                  {new Date(session.updatedAt).toLocaleString("id-ID")}
                </p>
              </div>
              {!session.isCurrent && (
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate({ sessionId: session.id })}
                >
                  Cabut
                </Button>
              )}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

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
      <PageHeader
        title="Keamanan Akun"
        description="Kelola autentikasi dua faktor (TOTP) untuk akun Anda."
      />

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
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}
          {message && (
            <div className="rounded-md border border-success/40 bg-success p-3 text-sm text-success-foreground">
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

      <SessionsCard />
    </div>
  );
}

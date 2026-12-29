"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { api } from "~/trpc/react";

export default function AcceptInvitationPage() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const utils = api.useUtils();
  const [accepted, setAccepted] = useState(false);

  const accept = api.staff.acceptInvitation.useMutation({
    onSuccess: async () => {
      setAccepted(true);
      await utils.auth.me.invalidate();
    },
  });

  return (
    <div className="mx-auto max-w-lg">
      <Card>
        <CardHeader>
          <CardTitle>Terima Undangan</CardTitle>
          <CardDescription>
            Terima undangan untuk bergabung dengan merchant di Kasirium.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {accepted ? (
            <>
              <Alert variant="success">
                <AlertDescription>
                  Undangan berhasil diterima. Akses merchant Anda sudah aktif.
                </AlertDescription>
              </Alert>
              <Button asChild>
                <Link href="/dashboard">Ke Dashboard</Link>
              </Button>
            </>
          ) : (
            <>
              {!token && (
                <Alert variant="destructive">
                  <AlertDescription>
                    Token undangan tidak ditemukan pada URL.
                  </AlertDescription>
                </Alert>
              )}
              {accept.error && (
                <Alert variant="destructive">
                  <AlertDescription>{accept.error.message}</AlertDescription>
                </Alert>
              )}
              <Button
                type="button"
                disabled={!token || accept.isPending}
                onClick={() => accept.mutate({ token })}
              >
                {accept.isPending ? "Memproses..." : "Terima Undangan"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

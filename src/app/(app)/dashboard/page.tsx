"use client";

import Link from "next/link";

import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { api } from "~/trpc/react";

export default function DashboardPage() {
  const { data, isLoading, error } = api.auth.me.useQuery();

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Memuat data akun...</p>;
  }

  if (error) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Gagal memuat data: {error.message}
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Foundation Phase 1 siap. Modul POS akan dibangun pada Phase 2–4.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Akun</CardTitle>
          <CardDescription>Informasi user yang sedang login.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <span className="text-muted-foreground">Nama: </span>
            {data.user.name}
          </div>
          <div>
            <span className="text-muted-foreground">Email: </span>
            {data.user.email}
          </div>
          <div>
            <span className="text-muted-foreground">Username: </span>
            {data.user.username ?? "-"}
          </div>
          <div>
            <span className="text-muted-foreground">MFA: </span>
            {data.user.twoFactorEnabled ? "Aktif" : "Nonaktif"}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Merchant & Outlet</CardTitle>
            <CardDescription>
              Membership dan permission aktif dari RBAC.
            </CardDescription>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href="/dashboard/account/security">Atur Keamanan</Link>
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.memberships.length === 0 ? (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Anda belum terhubung ke merchant mana pun.
              </p>
              <Button asChild size="sm">
                <Link href="/onboarding">Mulai Onboarding</Link>
              </Button>
            </div>
          ) : (
            data.memberships.map((membership) => (
              <div
                key={membership.memberId}
                className="rounded-lg border p-4 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">{membership.merchantName}</p>
                    <p className="text-xs text-muted-foreground">
                      {membership.outletName ?? "Semua outlet"} ·{" "}
                      {membership.roleName} ({membership.roleCode})
                    </p>
                  </div>
                  <span className="rounded-full bg-primary/10 px-2 py-1 text-xs text-primary">
                    {membership.permissions.length} permission
                  </span>
                </div>
                <p className="mt-3 text-xs break-words text-muted-foreground">
                  {membership.permissions.join(", ")}
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

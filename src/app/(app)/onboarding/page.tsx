import Link from "next/link";

import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";

export default function OnboardingPage() {
  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Onboarding Merchant</CardTitle>
        <CardDescription>
          Pembuatan merchant dan outlet pertama akan tersedia pada Phase 2
          (modul Merchant & Outlet).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Untuk sementara, gunakan akun demo hasil seed untuk melihat membership
          dan permission RBAC di dashboard.
        </p>
        <Button asChild>
          <Link href="/dashboard">Ke Dashboard</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { FormField } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { api } from "~/trpc/react";

export default function OnboardingPage() {
  const router = useRouter();
  const utils = api.useUtils();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    address: "",
    phone: "",
    timezone: "Asia/Jakarta",
    outletName: "Outlet Utama",
    outletCode: "MAIN",
    outletAddress: "",
    outletPhone: "",
    requireShift: true,
  });

  const onboarding = api.merchant.onboarding.useMutation({
    onSuccess: async () => {
      await utils.auth.me.invalidate();
      router.push("/dashboard");
      router.refresh();
    },
    onError: (mutationError) => setError(mutationError.message),
  });

  const update = (key: keyof typeof form, value: string | boolean) =>
    setForm((current) => ({ ...current, [key]: value }));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Onboarding Merchant"
        description="Buat merchant dan outlet pertama Anda untuk mulai menggunakan Kasirium."
      />

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          onboarding.mutate({
            name: form.name,
            address: form.address || undefined,
            phone: form.phone || undefined,
            timezone: form.timezone,
            requireShift: form.requireShift,
            outletName: form.outletName,
            outletCode: form.outletCode || "MAIN",
            outletAddress: form.outletAddress || undefined,
            outletPhone: form.outletPhone || undefined,
          });
        }}
      >
        <Card>
          <CardHeader>
            <CardTitle>Informasi Usaha</CardTitle>
            <CardDescription>
              Data merchant dan preferensi default.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Nama usaha"
              htmlFor="merchant-name"
              className="sm:col-span-2"
            >
              <Input
                id="merchant-name"
                value={form.name}
                onChange={(event) => update("name", event.target.value)}
                placeholder="Contoh: Warung Barokah"
                required
              />
            </FormField>
            <FormField label="Telepon" htmlFor="merchant-phone">
              <Input
                id="merchant-phone"
                value={form.phone}
                onChange={(event) => update("phone", event.target.value)}
              />
            </FormField>
            <FormField label="Timezone" htmlFor="merchant-timezone">
              <Input
                id="merchant-timezone"
                value={form.timezone}
                onChange={(event) => update("timezone", event.target.value)}
                required
              />
            </FormField>
            <FormField
              label="Alamat"
              htmlFor="merchant-address"
              className="sm:col-span-2"
            >
              <Input
                id="merchant-address"
                value={form.address}
                onChange={(event) => update("address", event.target.value)}
              />
            </FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Outlet Pertama</CardTitle>
            <CardDescription>
              Outlet adalah lokasi fisik/kasir di bawah merchant.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField label="Nama outlet" htmlFor="outlet-name">
              <Input
                id="outlet-name"
                value={form.outletName}
                onChange={(event) => update("outletName", event.target.value)}
                required
              />
            </FormField>
            <FormField label="Kode outlet" htmlFor="outlet-code">
              <Input
                id="outlet-code"
                value={form.outletCode}
                onChange={(event) => update("outletCode", event.target.value)}
                required
              />
            </FormField>
            <FormField label="Telepon outlet" htmlFor="outlet-phone">
              <Input
                id="outlet-phone"
                value={form.outletPhone}
                onChange={(event) => update("outletPhone", event.target.value)}
              />
            </FormField>
            <FormField label="Alamat outlet" htmlFor="outlet-address">
              <Input
                id="outlet-address"
                value={form.outletAddress}
                onChange={(event) =>
                  update("outletAddress", event.target.value)
                }
              />
            </FormField>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={form.requireShift}
                onChange={(event) =>
                  update("requireShift", event.target.checked)
                }
              />
              Wajibkan shift sebelum transaksi
            </label>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={onboarding.isPending}>
            {onboarding.isPending ? "Menyimpan..." : "Buat Merchant"}
          </Button>
        </div>
      </form>
    </div>
  );
}

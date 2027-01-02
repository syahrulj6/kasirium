"use client";

import { useState } from "react";
import { toast } from "sonner";

import { FormField, selectClassName } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

type MerchantData = {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  timezone: string;
  receiptFooter: string | null;
  requireShift: boolean;
  taxInclusiveDefault: boolean;
};

const TIMEZONES = [
  "Asia/Jakarta",
  "Asia/Makassar",
  "Asia/Jayapura",
  "Asia/Singapore",
  "UTC",
];

function MerchantSettingsForm({
  merchant,
  canManage,
}: {
  merchant: MerchantData;
  canManage: boolean;
}) {
  const utils = api.useUtils();
  const [form, setForm] = useState({
    name: merchant.name,
    address: merchant.address ?? "",
    phone: merchant.phone ?? "",
    timezone: merchant.timezone,
    receiptFooter: merchant.receiptFooter ?? "",
    requireShift: merchant.requireShift,
    taxInclusiveDefault: merchant.taxInclusiveDefault,
  });

  const updateMerchant = api.merchant.update.useMutation({
    onSuccess: async () => {
      toast.success("Pengaturan disimpan");
      await utils.merchant.get.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        updateMerchant.mutate({
          merchantId: merchant.id,
          name: form.name,
          address: form.address || null,
          phone: form.phone || null,
          timezone: form.timezone,
          receiptFooter: form.receiptFooter || null,
          requireShift: form.requireShift,
          taxInclusiveDefault: form.taxInclusiveDefault,
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label="Nama usaha"
          htmlFor="settings-name"
          className="sm:col-span-2"
        >
          <Input
            id="settings-name"
            value={form.name}
            disabled={!canManage}
            onChange={(event) =>
              setForm((current) => ({ ...current, name: event.target.value }))
            }
            required
          />
        </FormField>
        <FormField label="Telepon" htmlFor="settings-phone">
          <Input
            id="settings-phone"
            value={form.phone}
            disabled={!canManage}
            onChange={(event) =>
              setForm((current) => ({ ...current, phone: event.target.value }))
            }
          />
        </FormField>
        <FormField label="Timezone" htmlFor="settings-timezone">
          <select
            id="settings-timezone"
            className={selectClassName}
            value={form.timezone}
            disabled={!canManage}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                timezone: event.target.value,
              }))
            }
          >
            {[...new Set([...TIMEZONES, form.timezone])].map((timezone) => (
              <option key={timezone} value={timezone}>
                {timezone}
              </option>
            ))}
          </select>
        </FormField>
        <FormField
          label="Alamat"
          htmlFor="settings-address"
          className="sm:col-span-2"
        >
          <Input
            id="settings-address"
            value={form.address}
            disabled={!canManage}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                address: event.target.value,
              }))
            }
          />
        </FormField>
        <FormField
          label="Footer struk"
          htmlFor="settings-footer"
          className="sm:col-span-2"
        >
          <Input
            id="settings-footer"
            value={form.receiptFooter}
            disabled={!canManage}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                receiptFooter: event.target.value,
              }))
            }
          />
        </FormField>
      </div>
      <div className="space-y-2 rounded-lg border p-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.requireShift}
            disabled={!canManage}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                requireShift: event.target.checked,
              }))
            }
          />
          Wajibkan shift sebelum transaksi
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.taxInclusiveDefault}
            disabled={!canManage}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                taxInclusiveDefault: event.target.checked,
              }))
            }
          />
          Harga default termasuk pajak
        </label>
      </div>
      <Button type="submit" disabled={!canManage || updateMerchant.isPending}>
        {updateMerchant.isPending ? "Menyimpan..." : "Simpan"}
      </Button>
    </form>
  );
}

function PaymentGatewayForm({
  merchantId,
  initial,
}: {
  merchantId: string;
  initial: {
    configured: boolean;
    isProduction: boolean;
    isActive: boolean;
    maskedServerKey: string | null;
  };
}) {
  const utils = api.useUtils();
  const [serverKey, setServerKey] = useState("");
  const [isProduction, setIsProduction] = useState(initial.isProduction);
  const [isActive, setIsActive] = useState(initial.isActive);

  const save = api.paymentGateway.saveConfig.useMutation({
    onSuccess: async () => {
      toast.success("Konfigurasi Midtrans disimpan");
      setServerKey("");
      await utils.paymentGateway.getConfig.invalidate();
      await utils.paymentGateway.status.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const testConnection = api.paymentGateway.testConnection.useMutation({
    onSuccess: (result) => {
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    },
    onError: (error) => toast.error(error.message),
  });

  const webhookUrl = `${process.env.NEXT_PUBLIC_BASE_URL ?? ""}/api/webhooks/pos/midtrans`;

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({
          merchantId,
          serverKey: serverKey.trim() || undefined,
          isProduction,
          isActive,
        });
      }}
    >
      <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">Status Midtrans QRIS</p>
        <p>
          {initial.configured
            ? `Tersimpan: ${initial.maskedServerKey ?? "••••"}`
            : "Belum dikonfigurasi"}
        </p>
        <p className="mt-1 break-all">
          Notification URL POS (daftarkan di dashboard Midtrans merchant):{" "}
          <span className="font-mono text-foreground">{webhookUrl}</span>
        </p>
        <p className="mt-1">
          Aktifkan pembayaran QRIS di dashboard Midtrans merchant dan gunakan
          Server Key dengan izin Core API.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Server Key Midtrans" htmlFor="gateway-server-key">
          <Input
            id="gateway-server-key"
            type="password"
            autoComplete="off"
            placeholder={
              initial.configured
                ? "Kosongkan untuk mempertahankan key"
                : "SB-Mid-server-..."
            }
            value={serverKey}
            onChange={(event) => setServerKey(event.target.value)}
          />
        </FormField>
        <FormField label="Environment" htmlFor="gateway-env">
          <select
            id="gateway-env"
            className={selectClassName}
            value={isProduction ? "PRODUCTION" : "SANDBOX"}
            onChange={(event) =>
              setIsProduction(event.target.value === "PRODUCTION")
            }
          >
            <option value="SANDBOX">Sandbox</option>
            <option value="PRODUCTION">Production</option>
          </select>
        </FormField>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isActive}
          onChange={(event) => setIsActive(event.target.checked)}
        />
        Aktifkan Midtrans QRIS di POS
      </label>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Menyimpan..." : "Simpan Konfigurasi"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={testConnection.isPending}
          onClick={() =>
            testConnection.mutate({
              merchantId,
              serverKey: serverKey.trim() || undefined,
              isProduction,
            })
          }
        >
          {testConnection.isPending ? "Menguji..." : "Test Koneksi"}
        </Button>
      </div>
    </form>
  );
}

function PaymentGatewayCard({ merchantId }: { merchantId: string }) {
  const config = api.paymentGateway.getConfig.useQuery({ merchantId });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          Payment Gateway (Midtrans QRIS)
        </CardTitle>
        <CardDescription>
          Konfigurasi Midtrans milik merchant untuk pembayaran QRIS di POS.
          Server key disimpan terenkripsi.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {config.isLoading ? (
          <div className="h-48 animate-pulse rounded-lg bg-muted" />
        ) : config.data ? (
          <PaymentGatewayForm
            key={`${config.data.configured}-${config.data.isProduction}-${config.data.isActive}-${config.data.maskedServerKey}`}
            merchantId={merchantId}
            initial={{
              configured: config.data.configured,
              isProduction: config.data.isProduction,
              isActive: config.data.isActive,
              maskedServerKey: config.data.maskedServerKey,
            }}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

export default function SettingsPage() {
  const { merchantId, can } = useActiveMerchant();

  const merchant = api.merchant.get.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );

  if (!merchantId) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Belum ada merchant. Buka menu Onboarding terlebih dahulu.
      </div>
    );
  }

  const canManage = can("merchant.manage");

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title="Pengaturan Merchant"
        description="Informasi usaha dan preferensi transaksi."
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Detail Usaha</CardTitle>
          <CardDescription>
            {canManage
              ? "Perubahan berlaku untuk semua outlet."
              : "Anda tidak memiliki izin mengubah pengaturan."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {merchant.isLoading ? (
            <div className="h-64 animate-pulse rounded-lg bg-muted" />
          ) : merchant.data ? (
            <MerchantSettingsForm
              key={merchant.data.id}
              merchant={merchant.data}
              canManage={canManage}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              Merchant tidak ditemukan.
            </p>
          )}
        </CardContent>
      </Card>

      {canManage && merchantId && (
        <PaymentGatewayCard merchantId={merchantId} />
      )}
    </div>
  );
}

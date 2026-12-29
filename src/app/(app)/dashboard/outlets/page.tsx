"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus, Store } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "~/components/app/confirm-dialog";
import { DataTable } from "~/components/app/data-table";
import { FormField } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { StatusBadge } from "~/components/app/status-badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

export default function OutletsPage() {
  const { merchantId, can, me } = useActiveMerchant();
  const utils = api.useUtils();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [archiveId, setArchiveId] = useState<string | null>(null);

  const outlets = api.merchant.outlets.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );

  const createOutlet = api.merchant.createOutlet.useMutation({
    onSuccess: async () => {
      toast.success("Outlet berhasil dibuat");
      setCode("");
      setName("");
      setIsDefault(false);
      setOpen(false);
      await utils.merchant.outlets.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const updateOutlet = api.merchant.updateOutlet.useMutation({
    onSuccess: async () => {
      toast.success("Outlet diperbarui");
      await utils.merchant.outlets.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const archiveOutlet = api.merchant.archiveOutlet.useMutation({
    onSuccess: async () => {
      toast.success("Outlet diarsipkan");
      setArchiveId(null);
      await utils.merchant.outlets.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  if (me.isLoading) {
    return <div className="h-32 animate-pulse rounded-xl bg-muted" />;
  }
  if (!merchantId) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Belum ada merchant. Buka menu Onboarding terlebih dahulu.
      </div>
    );
  }

  const canManage = can("outlet.manage");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Outlet"
        description="Kelola outlet fisik atau kasir di bawah merchant Anda."
        actions={
          canManage ? (
            <Button onClick={() => setOpen(true)}>
              <Plus className="size-4" />
              Tambah Outlet
            </Button>
          ) : null
        }
      />

      <DataTable
        loading={outlets.isLoading}
        rows={outlets.data}
        rowKey={(outlet) => outlet.id}
        empty="Belum ada outlet."
        columns={[
          {
            key: "code",
            header: "Kode",
            cell: (outlet) => (
              <span className="font-mono text-xs">{outlet.code}</span>
            ),
          },
          {
            key: "name",
            header: "Nama",
            cell: (outlet) => (
              <div className="flex items-center gap-2">
                <span className="font-medium">{outlet.name}</span>
                {outlet.isDefault && (
                  <StatusBadge
                    status="ACTIVE"
                    className="bg-primary/10 text-primary"
                  />
                )}
              </div>
            ),
          },
          {
            key: "status",
            header: "Status",
            cell: (outlet) => (
              <StatusBadge status={outlet.isActive ? "ACTIVE" : "SUSPENDED"} />
            ),
          },
          {
            key: "actions",
            header: "",
            className: "text-right",
            cell: (outlet) => (
              <div className="flex justify-end gap-2">
                {outlet.isActive && (
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/pos/${outlet.id}`}>Buka POS</Link>
                  </Button>
                )}
                {canManage && !outlet.isDefault && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={updateOutlet.isPending}
                    onClick={() =>
                      updateOutlet.mutate({
                        merchantId,
                        outletId: outlet.id,
                        isDefault: true,
                      })
                    }
                  >
                    Default
                  </Button>
                )}
                {canManage && (outlets.data?.length ?? 0) > 1 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => setArchiveId(outlet.id)}
                  >
                    Arsipkan
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Outlet</DialogTitle>
            <DialogDescription>
              Outlet baru akan otomatis memiliki saldo stok untuk produk yang
              dilacak.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              createOutlet.mutate({ merchantId, code, name, isDefault });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Kode outlet" htmlFor="new-outlet-code">
                <Input
                  id="new-outlet-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  required
                />
              </FormField>
              <FormField label="Nama outlet" htmlFor="new-outlet-name">
                <Input
                  id="new-outlet-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </FormField>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(event) => setIsDefault(event.target.checked)}
              />
              Jadikan outlet default
            </label>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createOutlet.isPending}>
                <Store className="size-4" />
                {createOutlet.isPending ? "Menyimpan..." : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiveId)}
        onOpenChange={(value) => !value && setArchiveId(null)}
        title="Arsipkan outlet?"
        description="Outlet yang diarsipkan tidak dapat dipilih untuk transaksi baru. Riwayat transaksi tetap tersimpan."
        confirmLabel="Arsipkan"
        onConfirm={() => {
          if (archiveId) {
            archiveOutlet.mutate({ merchantId, outletId: archiveId });
          }
        }}
      />
    </div>
  );
}

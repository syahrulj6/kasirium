"use client";

import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "~/components/app/confirm-dialog";
import { DataTable } from "~/components/app/data-table";
import { FormField } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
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
import { formatRupiah } from "~/lib/format";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

export default function CustomersPage() {
  const { merchantId, can } = useActiveMerchant();
  const utils = api.useUtils();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    creditLimit: "0",
  });

  const customers = api.customer.list.useQuery(
    {
      merchantId: merchantId ?? "",
      search: search || undefined,
      page: 1,
      pageSize: 50,
    },
    { enabled: Boolean(merchantId) },
  );

  const createCustomer = api.customer.create.useMutation({
    onSuccess: async () => {
      toast.success("Pelanggan ditambahkan");
      setForm({
        name: "",
        phone: "",
        email: "",
        address: "",
        creditLimit: "0",
      });
      setOpen(false);
      await utils.customer.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const archiveCustomer = api.customer.archive.useMutation({
    onSuccess: async () => {
      toast.success("Pelanggan diarsipkan");
      setArchiveId(null);
      await utils.customer.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  if (!merchantId) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Belum ada merchant. Buka menu Onboarding terlebih dahulu.
      </div>
    );
  }

  const canManage = can("customer.manage");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pelanggan"
        description="Data pelanggan untuk riwayat transaksi dan piutang."
        actions={
          canManage ? (
            <Button onClick={() => setOpen(true)}>
              <Plus className="size-4" />
              Tambah Pelanggan
            </Button>
          ) : null
        }
      />

      <div className="relative max-w-sm">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Cari nama / telepon / email"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="pl-9"
        />
      </div>

      <DataTable
        loading={customers.isLoading}
        rows={customers.data?.items}
        rowKey={(customer) => customer.id}
        empty="Belum ada pelanggan."
        columns={[
          {
            key: "name",
            header: "Nama",
            cell: (customer) => (
              <div>
                <p className="font-medium">{customer.name}</p>
                {customer.email && (
                  <p className="text-xs text-muted-foreground">
                    {customer.email}
                  </p>
                )}
              </div>
            ),
          },
          {
            key: "phone",
            header: "Telepon",
            cell: (customer) => customer.phone ?? "-",
          },
          {
            key: "limit",
            header: "Batas Kredit",
            className: "text-right",
            cell: (customer) => (
              <span className="tabular-nums">
                {formatRupiah(Number(customer.creditLimit))}
              </span>
            ),
          },
          {
            key: "actions",
            header: "",
            className: "text-right",
            cell: (customer) =>
              canManage ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => setArchiveId(customer.id)}
                >
                  Arsipkan
                </Button>
              ) : null,
          },
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Pelanggan</DialogTitle>
            <DialogDescription>
              Pelanggan dapat digunakan untuk penjualan kredit dan piutang.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              createCustomer.mutate({
                merchantId,
                name: form.name,
                phone: form.phone || undefined,
                email: form.email || undefined,
                address: form.address || undefined,
                creditLimit: form.creditLimit || "0",
              });
            }}
          >
            <FormField label="Nama" htmlFor="customer-name">
              <Input
                id="customer-name"
                value={form.name}
                onChange={(event) =>
                  setForm((f) => ({ ...f, name: event.target.value }))
                }
                required
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Telepon" htmlFor="customer-phone">
                <Input
                  id="customer-phone"
                  value={form.phone}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, phone: event.target.value }))
                  }
                />
              </FormField>
              <FormField label="Email" htmlFor="customer-email">
                <Input
                  id="customer-email"
                  type="email"
                  value={form.email}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, email: event.target.value }))
                  }
                />
              </FormField>
            </div>
            <FormField label="Alamat" htmlFor="customer-address">
              <Input
                id="customer-address"
                value={form.address}
                onChange={(event) =>
                  setForm((f) => ({ ...f, address: event.target.value }))
                }
              />
            </FormField>
            <FormField
              label="Batas kredit (0 = tanpa batas)"
              htmlFor="customer-limit"
            >
              <Input
                id="customer-limit"
                type="number"
                min="0"
                value={form.creditLimit}
                onChange={(event) =>
                  setForm((f) => ({ ...f, creditLimit: event.target.value }))
                }
              />
            </FormField>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createCustomer.isPending}>
                {createCustomer.isPending ? "Menyimpan..." : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiveId)}
        onOpenChange={(value) => !value && setArchiveId(null)}
        title="Arsipkan pelanggan?"
        description="Pelanggan yang diarsipkan tidak muncul di pilihan transaksi baru."
        confirmLabel="Arsipkan"
        onConfirm={() => {
          if (archiveId) {
            archiveCustomer.mutate({ merchantId, customerId: archiveId });
          }
        }}
      />
    </div>
  );
}

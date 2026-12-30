"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "~/components/app/confirm-dialog";
import { DataTable } from "~/components/app/data-table";
import { FormField, selectClassName } from "~/components/app/form-field";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

export default function OpnamePage() {
  const { merchantId, outletId: defaultOutletId, can } = useActiveMerchant();
  const utils = api.useUtils();
  const canManage = can("inventory.adjust");

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    outletId: "",
    notes: "",
  });

  const outlets = api.merchant.outlets.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );
  const opnames = api.opname.list.useQuery(
    { merchantId: merchantId ?? "", page: 1, pageSize: 50 },
    { enabled: Boolean(merchantId) },
  );
  const detail = api.opname.get.useQuery(
    { merchantId: merchantId ?? "", opnameId: selectedId ?? "" },
    { enabled: Boolean(merchantId && selectedId) },
  );

  const createOpname = api.opname.create.useMutation({
    onSuccess: async (data) => {
      toast.success(`Opname ${data.opnameNo} dibuat (${data.itemCount} item)`);
      setCreateOpen(false);
      setForm({ outletId: "", notes: "" });
      await utils.opname.list.invalidate();
      setSelectedId(data.id);
    },
    onError: (error) => toast.error(error.message),
  });

  const updateItems = api.opname.updateItems.useMutation();
  const completeOpname = api.opname.complete.useMutation({
    onSuccess: async (data) => {
      toast.success(`Opname selesai (${data.adjustedItems} item disesuaikan)`);
      await utils.opname.list.invalidate();
      await utils.opname.get.invalidate();
      await utils.inventory.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
  const cancelOpname = api.opname.cancel.useMutation({
    onSuccess: async () => {
      toast.success("Opname dibatalkan");
      setCancelId(null);
      await utils.opname.list.invalidate();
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

  const formOutletId =
    form.outletId || defaultOutletId || outlets.data?.[0]?.id || "";
  const items = detail.data?.items ?? [];
  const countedValue = (item: { id: string; countedQty: string | null }) =>
    counted[item.id] ?? item.countedQty ?? "";
  const allCounted =
    items.length > 0 && items.every((item) => countedValue(item).trim() !== "");

  const buildItems = () =>
    items.map((item) => ({
      itemId: item.id,
      countedQty: countedValue(item),
    }));

  const saveCounts = async () => {
    if (!detail.data || !allCounted) {
      toast.error("Semua item harus dihitung terlebih dahulu");
      return false;
    }
    await updateItems.mutateAsync({
      merchantId,
      opnameId: detail.data.id,
      items: buildItems(),
    });
    await utils.opname.get.invalidate();
    return true;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stok Opname"
        description="Hitung stok fisik dan sesuaikan saldo sistem."
        actions={
          canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              Mulai Opname
            </Button>
          ) : null
        }
      />

      <DataTable
        loading={opnames.isLoading}
        rows={opnames.data?.items}
        rowKey={(opname) => opname.id}
        empty="Belum ada stock opname."
        columns={[
          {
            key: "no",
            header: "Nomor",
            cell: (opname) => (
              <div>
                <p className="font-mono text-xs font-medium">
                  {opname.opnameNo}
                </p>
                <p className="text-xs text-muted-foreground">
                  {opname.outletName}
                </p>
              </div>
            ),
          },
          {
            key: "progress",
            header: "Progress",
            cell: (opname) => `${opname.countedCount}/${opname.itemCount} item`,
          },
          {
            key: "date",
            header: "Dibuat",
            cell: (opname) => (
              <span className="text-xs">
                {new Date(opname.createdAt).toLocaleDateString("id-ID")}
              </span>
            ),
          },
          {
            key: "status",
            header: "Status",
            cell: (opname) => <StatusBadge status={opname.status} />,
          },
          {
            key: "actions",
            header: "",
            className: "text-right",
            cell: (opname) => (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSelectedId(opname.id);
                  setCounted({});
                }}
              >
                Detail
              </Button>
            ),
          },
        ]}
      />

      <Sheet
        open={Boolean(selectedId)}
        onOpenChange={(open) => !open && setSelectedId(null)}
      >
        <SheetContent
          side="right"
          className="w-full overflow-y-auto sm:max-w-2xl"
        >
          {detail.data ? (
            <>
              <SheetHeader>
                <SheetTitle>{detail.data.opnameNo}</SheetTitle>
                <SheetDescription>
                  {detail.data.outletName} · {detail.data.items.length} item
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-4 px-4 pb-6 text-sm">
                <StatusBadge status={detail.data.status} />
                <div className="rounded-lg border">
                  {detail.data.items.map((item) => {
                    const value = countedValue(item);
                    const countedNum = Number(value);
                    const difference =
                      value.trim() === ""
                        ? null
                        : countedNum - Number(item.systemQty);
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 border-b p-3 last:border-0"
                      >
                        <div>
                          <p className="font-medium">{item.productName}</p>
                          <p className="text-xs text-muted-foreground">
                            {item.productSku} · sistem {item.systemQty}{" "}
                            {item.unit}
                            {difference !== null && difference !== 0 && (
                              <span
                                className={
                                  difference > 0
                                    ? "text-success-foreground"
                                    : "text-destructive"
                                }
                              >
                                {" "}
                                · selisih {difference > 0 ? "+" : ""}
                                {difference}
                              </span>
                            )}
                          </p>
                        </div>
                        {detail.data.status === "DRAFT" && canManage ? (
                          <Input
                            type="number"
                            min="0"
                            step="0.001"
                            placeholder="Qty fisik"
                            className="h-8 w-28"
                            value={value}
                            onChange={(event) =>
                              setCounted((f) => ({
                                ...f,
                                [item.id]: event.target.value,
                              }))
                            }
                          />
                        ) : (
                          <span className="font-medium tabular-nums">
                            {item.countedQty ?? "-"}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
                {detail.data.status === "DRAFT" && canManage && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      disabled={!allCounted || updateItems.isPending}
                      onClick={() => void saveCounts().catch(() => undefined)}
                    >
                      Simpan Hitung
                    </Button>
                    <Button
                      disabled={
                        !allCounted ||
                        updateItems.isPending ||
                        completeOpname.isPending
                      }
                      onClick={() => {
                        void (async () => {
                          try {
                            const saved = await saveCounts();
                            if (!saved) return;
                            await completeOpname.mutateAsync({
                              merchantId,
                              opnameId: detail.data.id,
                            });
                          } catch (error) {
                            toast.error(
                              error instanceof Error
                                ? error.message
                                : "Gagal menyelesaikan opname",
                            );
                          }
                        })();
                      }}
                    >
                      {completeOpname.isPending
                        ? "Memproses..."
                        : "Selesaikan Opname"}
                    </Button>
                    <Button
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => setCancelId(detail.data.id)}
                    >
                      Batalkan
                    </Button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="p-6 text-sm text-muted-foreground">Memuat...</div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mulai Stock Opname</DialogTitle>
            <DialogDescription>
              Sistem mengambil snapshot saldo stok saat ini. Selesaikan sebelum
              ada transaksi yang mengubah stok.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              createOpname.mutate({
                merchantId,
                outletId: formOutletId,
                notes: form.notes || undefined,
              });
            }}
          >
            <FormField label="Outlet" htmlFor="opname-outlet">
              <select
                id="opname-outlet"
                className={selectClassName}
                value={formOutletId}
                onChange={(event) =>
                  setForm((f) => ({ ...f, outletId: event.target.value }))
                }
                required
              >
                {outlets.data
                  ?.filter((outlet) => outlet.isActive)
                  .map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </option>
                  ))}
              </select>
            </FormField>
            <FormField label="Catatan (opsional)" htmlFor="opname-notes">
              <Input
                id="opname-notes"
                value={form.notes}
                onChange={(event) =>
                  setForm((f) => ({ ...f, notes: event.target.value }))
                }
              />
            </FormField>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createOpname.isPending}>
                {createOpname.isPending ? "Membuat..." : "Mulai Opname"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(cancelId)}
        onOpenChange={(open) => !open && setCancelId(null)}
        title="Batalkan stock opname?"
        description="Opname draft yang dibatalkan tidak mengubah stok."
        confirmLabel="Batalkan"
        onConfirm={() => {
          if (cancelId) {
            cancelOpname.mutate({ merchantId, opnameId: cancelId });
          }
        }}
      />
    </div>
  );
}

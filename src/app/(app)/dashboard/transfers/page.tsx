"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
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

type TransferItemForm = { productId: string; qty: string };

export default function TransfersPage() {
  const { merchantId, can } = useActiveMerchant();
  const utils = api.useUtils();
  const canManage = can("inventory.adjust");

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [receiveForm, setReceiveForm] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    fromOutletId: "",
    toOutletId: "",
    notes: "",
    items: [{ productId: "", qty: "1" }] as TransferItemForm[],
  });

  const outlets = api.merchant.outlets.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );
  const products = api.catalog.listProducts.useQuery(
    { merchantId: merchantId ?? "", page: 1, pageSize: 100 },
    { enabled: Boolean(merchantId) },
  );
  const transfers = api.transfer.list.useQuery(
    { merchantId: merchantId ?? "", page: 1, pageSize: 50 },
    { enabled: Boolean(merchantId) },
  );
  const detail = api.transfer.get.useQuery(
    { merchantId: merchantId ?? "", transferId: selectedId ?? "" },
    { enabled: Boolean(merchantId && selectedId) },
  );

  const createTransfer = api.transfer.create.useMutation({
    onSuccess: async () => {
      toast.success("Transfer draft dibuat");
      setCreateOpen(false);
      setForm({
        fromOutletId: "",
        toOutletId: "",
        notes: "",
        items: [{ productId: "", qty: "1" }],
      });
      await utils.transfer.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const sendTransfer = api.transfer.send.useMutation({
    onSuccess: async () => {
      toast.success("Transfer dikirim, stok outlet asal berkurang");
      await utils.transfer.list.invalidate();
      await utils.transfer.get.invalidate();
      await utils.inventory.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const receiveTransfer = api.transfer.receive.useMutation({
    onSuccess: async () => {
      toast.success("Penerimaan transfer dicatat");
      setReceiveForm({});
      await utils.transfer.list.invalidate();
      await utils.transfer.get.invalidate();
      await utils.inventory.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const cancelTransfer = api.transfer.cancel.useMutation({
    onSuccess: async () => {
      toast.success("Transfer dibatalkan");
      setCancelId(null);
      await utils.transfer.list.invalidate();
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

  const outletList = outlets.data ?? [];
  const fromOutletId = form.fromOutletId || outletList[0]?.id || "";
  const toOutletId =
    form.toOutletId ||
    outletList.find((outlet) => outlet.id !== fromOutletId)?.id ||
    "";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transfer Stok"
        description="Pindahkan stok antar outlet dengan status draft, dikirim, dan diterima."
        actions={
          canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              Buat Transfer
            </Button>
          ) : null
        }
      />

      <DataTable
        loading={transfers.isLoading}
        rows={transfers.data?.items}
        rowKey={(transfer) => transfer.id}
        empty="Belum ada transfer."
        columns={[
          {
            key: "no",
            header: "Nomor",
            cell: (transfer) => (
              <div>
                <p className="font-mono text-xs font-medium">
                  {transfer.transferNo}
                </p>
                <p className="text-xs text-muted-foreground">
                  {transfer.fromOutletName} → {transfer.toOutletName}
                </p>
              </div>
            ),
          },
          {
            key: "date",
            header: "Dibuat",
            cell: (transfer) => (
              <span className="text-xs">
                {new Date(transfer.createdAt).toLocaleDateString("id-ID")}
              </span>
            ),
          },
          {
            key: "items",
            header: "Item",
            cell: (transfer) => transfer.items.length,
          },
          {
            key: "status",
            header: "Status",
            cell: (transfer) => <StatusBadge status={transfer.status} />,
          },
          {
            key: "actions",
            header: "",
            className: "text-right",
            cell: (transfer) => (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSelectedId(transfer.id);
                  setReceiveForm({});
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
          className="w-full overflow-y-auto sm:max-w-xl"
        >
          {detail.data ? (
            <>
              <SheetHeader>
                <SheetTitle>{detail.data.transferNo}</SheetTitle>
                <SheetDescription>
                  {detail.data.fromOutletName} → {detail.data.toOutletName}
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-4 px-4 pb-6 text-sm">
                <StatusBadge status={detail.data.status} />
                <div className="rounded-lg border">
                  {detail.data.items.map((item) => {
                    const remaining =
                      Number(item.qty) - Number(item.qtyReceived);
                    const canReceive =
                      canManage &&
                      (detail.data.status === "IN_TRANSIT" ||
                        detail.data.status === "PARTIAL") &&
                      remaining > 0;
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 border-b p-3 last:border-0"
                      >
                        <div>
                          <p className="font-medium">{item.productName}</p>
                          <p className="text-xs text-muted-foreground">
                            {item.productSku} · dikirim {item.qty} · diterima{" "}
                            {item.qtyReceived}
                          </p>
                        </div>
                        {canReceive && (
                          <Input
                            type="number"
                            min="0"
                            max={remaining}
                            step="0.001"
                            placeholder={`Sisa ${remaining}`}
                            className="h-8 w-28"
                            value={receiveForm[item.id] ?? ""}
                            onChange={(event) =>
                              setReceiveForm((f) => ({
                                ...f,
                                [item.id]: event.target.value,
                              }))
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    {detail.data.status === "DRAFT" && (
                      <>
                        <Button
                          disabled={sendTransfer.isPending}
                          onClick={() =>
                            sendTransfer.mutate({
                              merchantId,
                              transferId: detail.data.id,
                            })
                          }
                        >
                          Kirim Transfer
                        </Button>
                        <Button
                          variant="outline"
                          className="text-destructive"
                          onClick={() => setCancelId(detail.data.id)}
                        >
                          Batalkan
                        </Button>
                      </>
                    )}
                    {(detail.data.status === "IN_TRANSIT" ||
                      detail.data.status === "PARTIAL") && (
                      <Button
                        disabled={receiveTransfer.isPending}
                        onClick={() => {
                          const items = Object.entries(receiveForm)
                            .filter(([, qty]) => Number(qty) > 0)
                            .map(([transferItemId, qtyReceived]) => ({
                              transferItemId,
                              qtyReceived,
                            }));
                          receiveTransfer.mutate({
                            merchantId,
                            transferId: detail.data.id,
                            items: items.length > 0 ? items : undefined,
                          });
                        }}
                      >
                        {receiveTransfer.isPending
                          ? "Menyimpan..."
                          : "Terima Transfer"}
                      </Button>
                    )}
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
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Buat Transfer Stok</DialogTitle>
            <DialogDescription>
              Transfer tersimpan sebagai draft hingga dikirim.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              createTransfer.mutate({
                merchantId,
                fromOutletId,
                toOutletId,
                notes: form.notes || undefined,
                items: form.items.map((item) => ({
                  productId: item.productId,
                  qty: item.qty,
                })),
              });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Outlet asal" htmlFor="transfer-from">
                <select
                  id="transfer-from"
                  className={selectClassName}
                  value={fromOutletId}
                  onChange={(event) =>
                    setForm((f) => ({
                      ...f,
                      fromOutletId: event.target.value,
                    }))
                  }
                  required
                >
                  {outletList.map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Outlet tujuan" htmlFor="transfer-to">
                <select
                  id="transfer-to"
                  className={selectClassName}
                  value={toOutletId}
                  onChange={(event) =>
                    setForm((f) => ({
                      ...f,
                      toOutletId: event.target.value,
                    }))
                  }
                  required
                >
                  {outletList.map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Item</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      items: [...f.items, { productId: "", qty: "1" }],
                    }))
                  }
                >
                  <Plus className="size-3.5" />
                  Tambah Item
                </Button>
              </div>
              {form.items.map((item, index) => (
                <div
                  key={index}
                  className="grid gap-2 sm:grid-cols-[1fr_90px_36px]"
                >
                  <select
                    aria-label={`Produk ${index + 1}`}
                    className={selectClassName}
                    value={item.productId}
                    onChange={(event) =>
                      setForm((f) => ({
                        ...f,
                        items: f.items.map((row, i) =>
                          i === index
                            ? { ...row, productId: event.target.value }
                            : row,
                        ),
                      }))
                    }
                    required
                  >
                    <option value="">Pilih produk</option>
                    {products.data?.items
                      .filter((product) => product.trackStock)
                      .map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name} ({product.sku})
                        </option>
                      ))}
                  </select>
                  <Input
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={item.qty}
                    onChange={(event) =>
                      setForm((f) => ({
                        ...f,
                        items: f.items.map((row, i) =>
                          i === index
                            ? { ...row, qty: event.target.value }
                            : row,
                        ),
                      }))
                    }
                    required
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={form.items.length <= 1}
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        items: f.items.filter((_, i) => i !== index),
                      }))
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>

            <FormField label="Catatan (opsional)" htmlFor="transfer-notes">
              <Input
                id="transfer-notes"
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
              <Button
                type="submit"
                disabled={
                  createTransfer.isPending ||
                  !fromOutletId ||
                  !toOutletId ||
                  fromOutletId === toOutletId
                }
              >
                {createTransfer.isPending ? "Menyimpan..." : "Buat Draft"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(cancelId)}
        onOpenChange={(open) => !open && setCancelId(null)}
        title="Batalkan transfer?"
        description="Hanya transfer draft yang dapat dibatalkan."
        confirmLabel="Batalkan"
        onConfirm={() => {
          if (cancelId) {
            cancelTransfer.mutate({ merchantId, transferId: cancelId });
          }
        }}
      />
    </div>
  );
}

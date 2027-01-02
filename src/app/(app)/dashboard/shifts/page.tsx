"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus, ShoppingCart } from "lucide-react";
import { toast } from "sonner";

import { DataTable } from "~/components/app/data-table";
import { FormField, selectClassName } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { StatusBadge } from "~/components/app/status-badge";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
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

export default function ShiftsPage() {
  const { merchantId, outletId: membershipOutletId, can } = useActiveMerchant();
  const utils = api.useUtils();
  const [selectedOutletId, setSelectedOutletId] = useState("");
  const [openShiftOpen, setOpenShiftOpen] = useState(false);
  const [closeShiftOpen, setCloseShiftOpen] = useState(false);
  const [openingCash, setOpeningCash] = useState("0");
  const [openNotes, setOpenNotes] = useState("");
  const [actualCash, setActualCash] = useState("");
  const [closeNotes, setCloseNotes] = useState("");
  const [cashDialogOpen, setCashDialogOpen] = useState(false);
  const [cashForm, setCashForm] = useState({
    type: "CASH_IN" as "CASH_IN" | "CASH_OUT",
    amount: "",
    reason: "",
    notes: "",
  });

  const outlets = api.merchant.outlets.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );

  const effectiveOutletId =
    selectedOutletId || membershipOutletId || outlets.data?.[0]?.id || "";

  const currentShift = api.shift.current.useQuery(
    {
      merchantId: merchantId ?? "",
      outletId: effectiveOutletId || undefined,
    },
    { enabled: Boolean(merchantId) },
  );
  const shifts = api.shift.list.useQuery(
    { merchantId: merchantId ?? "", page: 1, pageSize: 20 },
    { enabled: Boolean(merchantId) },
  );
  const cashMovements = api.shift.cashMovements.useQuery(
    {
      merchantId: merchantId ?? "",
      shiftId: currentShift.data?.id,
      page: 1,
      pageSize: 50,
    },
    { enabled: Boolean(merchantId && currentShift.data?.id) },
  );

  const addCashMovement = api.shift.cashMovement.useMutation({
    onSuccess: async () => {
      toast.success("Mutasi kas dicatat");
      setCashForm({ type: "CASH_IN", amount: "", reason: "", notes: "" });
      setCashDialogOpen(false);
      await utils.shift.current.invalidate();
      await utils.shift.cashMovements.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const openShift = api.shift.open.useMutation({
    onSuccess: async () => {
      toast.success("Shift dibuka");
      setOpenNotes("");
      setOpenShiftOpen(false);
      await utils.shift.current.invalidate();
      await utils.shift.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const closeShift = api.shift.close.useMutation({
    onSuccess: async () => {
      toast.success("Shift ditutup");
      setActualCash("");
      setCloseNotes("");
      setCloseShiftOpen(false);
      await utils.shift.current.invalidate();
      await utils.shift.list.invalidate();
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

  const shift = currentShift.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shift Kasir"
        description="Buka dan tutup shift dengan perhitungan kas otomatis."
        actions={
          <select
            aria-label="Pilih outlet"
            className={`${selectClassName} w-auto`}
            value={effectiveOutletId}
            onChange={(event) => setSelectedOutletId(event.target.value)}
          >
            {outlets.data?.map((outlet) => (
              <option key={outlet.id} value={outlet.id}>
                {outlet.name}
              </option>
            ))}
          </select>
        }
      />

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">Shift Saat Ini</CardTitle>
            <CardDescription>
              {shift
                ? `Dibuka ${new Date(shift.openedAt).toLocaleString("id-ID")}`
                : "Belum ada shift terbuka untuk Anda di outlet ini."}
            </CardDescription>
          </div>
          {shift ? (
            <StatusBadge status="OPEN" />
          ) : (
            <StatusBadge status="CLOSED" />
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {shift ? (
            <>
              <div className="grid gap-4 rounded-lg border bg-muted/30 p-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-muted-foreground">Modal awal</p>
                  <p className="text-lg font-semibold tabular-nums">
                    {formatRupiah(Number(shift.openingCash))}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    Kas seharusnya
                  </p>
                  <p className="text-lg font-semibold tabular-nums">
                    {formatRupiah(Number(shift.expectedCash ?? "0"))}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Outlet</p>
                  <p className="text-lg font-semibold">{shift.outletName}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {can("shift.close") && (
                  <Button onClick={() => setCloseShiftOpen(true)}>
                    Tutup Shift
                  </Button>
                )}
                {can("shift.open") && (
                  <>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setCashForm({
                          type: "CASH_IN",
                          amount: "",
                          reason: "",
                          notes: "",
                        });
                        setCashDialogOpen(true);
                      }}
                    >
                      Kas Masuk
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setCashForm({
                          type: "CASH_OUT",
                          amount: "",
                          reason: "",
                          notes: "",
                        });
                        setCashDialogOpen(true);
                      }}
                    >
                      Kas Keluar
                    </Button>
                  </>
                )}
                <Button asChild variant="outline">
                  <Link href={`/pos/${effectiveOutletId}`}>
                    <ShoppingCart className="size-4" />
                    Buka Layar Kasir
                  </Link>
                </Button>
              </div>

              {(cashMovements.data?.items.length ?? 0) > 0 && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">
                        Total kas masuk
                      </p>
                      <p className="font-semibold tabular-nums">
                        {formatRupiah(
                          (cashMovements.data?.items ?? [])
                            .filter((item) => item.type === "CASH_IN")
                            .reduce(
                              (sum, item) => sum + Number(item.amount),
                              0,
                            ),
                        )}
                      </p>
                    </div>
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">
                        Total kas keluar
                      </p>
                      <p className="font-semibold tabular-nums">
                        {formatRupiah(
                          (cashMovements.data?.items ?? [])
                            .filter((item) => item.type === "CASH_OUT")
                            .reduce(
                              (sum, item) =>
                                sum + Math.abs(Number(item.amount)),
                              0,
                            ),
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border p-2 text-xs">
                    {cashMovements.data?.items
                      .filter(
                        (item) =>
                          item.type === "CASH_IN" || item.type === "CASH_OUT",
                      )
                      .map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2"
                        >
                          <span>
                            {item.type === "CASH_IN" ? "Masuk" : "Keluar"} ·{" "}
                            {item.notes ?? "-"}
                          </span>
                          <span className="tabular-nums">
                            {formatRupiah(Math.abs(Number(item.amount)))}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            can("shift.open") && (
              <Button onClick={() => setOpenShiftOpen(true)}>
                <Plus className="size-4" />
                Buka Shift
              </Button>
            )
          )}
        </CardContent>
      </Card>

      <DataTable
        loading={shifts.isLoading}
        rows={shifts.data?.items}
        rowKey={(item) => item.id}
        empty="Belum ada shift."
        columns={[
          {
            key: "outlet",
            header: "Outlet",
            cell: (item) => (
              <div>
                <p className="font-medium">{item.outletName}</p>
                <p className="text-xs text-muted-foreground">
                  {item.cashierName}
                </p>
              </div>
            ),
          },
          {
            key: "opened",
            header: "Buka",
            cell: (item) => (
              <span className="text-xs">
                {new Date(item.openedAt).toLocaleString("id-ID")}
              </span>
            ),
          },
          {
            key: "closed",
            header: "Tutup",
            cell: (item) => (
              <span className="text-xs">
                {item.closedAt
                  ? new Date(item.closedAt).toLocaleString("id-ID")
                  : "-"}
              </span>
            ),
          },
          {
            key: "opening",
            header: "Modal",
            className: "text-right",
            cell: (item) => (
              <span className="tabular-nums">
                {formatRupiah(Number(item.openingCash))}
              </span>
            ),
          },
          {
            key: "expected",
            header: "Seharusnya",
            className: "text-right",
            cell: (item) =>
              item.expectedCash ? (
                <span className="tabular-nums">
                  {formatRupiah(Number(item.expectedCash))}
                </span>
              ) : (
                "-"
              ),
          },
          {
            key: "actual",
            header: "Aktual",
            className: "text-right",
            cell: (item) =>
              item.actualCash ? (
                <span className="tabular-nums">
                  {formatRupiah(Number(item.actualCash))}
                </span>
              ) : (
                "-"
              ),
          },
          {
            key: "diff",
            header: "Selisih",
            className: "text-right",
            cell: (item) =>
              item.cashDifference ? (
                <span
                  className={
                    Number(item.cashDifference) === 0
                      ? "tabular-nums"
                      : "font-medium text-destructive tabular-nums"
                  }
                >
                  {formatRupiah(Number(item.cashDifference))}
                </span>
              ) : (
                "-"
              ),
          },
          {
            key: "status",
            header: "Status",
            cell: (item) => <StatusBadge status={item.status} />,
          },
        ]}
      />

      <Dialog open={openShiftOpen} onOpenChange={setOpenShiftOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Buka Shift</DialogTitle>
            <DialogDescription>
              Masukkan modal awal kas di drawer.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              openShift.mutate({
                merchantId,
                outletId: effectiveOutletId,
                openingCash,
                notes: openNotes || undefined,
              });
            }}
          >
            <FormField label="Modal awal" htmlFor="opening-cash">
              <Input
                id="opening-cash"
                type="number"
                min="0"
                value={openingCash}
                onChange={(event) => setOpeningCash(event.target.value)}
                required
              />
            </FormField>
            <FormField label="Catatan (opsional)" htmlFor="open-notes">
              <Input
                id="open-notes"
                value={openNotes}
                onChange={(event) => setOpenNotes(event.target.value)}
              />
            </FormField>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpenShiftOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={openShift.isPending || !effectiveOutletId}
              >
                {openShift.isPending ? "Membuka..." : "Buka Shift"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={cashDialogOpen} onOpenChange={setCashDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {cashForm.type === "CASH_IN" ? "Kas Masuk" : "Kas Keluar"}
            </DialogTitle>
            <DialogDescription>
              Mutasi kas akan memengaruhi perhitungan kas seharusnya shift.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!shift) return;
              addCashMovement.mutate({
                merchantId,
                shiftId: shift.id,
                type: cashForm.type,
                amount: cashForm.amount,
                reason: cashForm.reason,
                notes: cashForm.notes || undefined,
              });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Tipe" htmlFor="cash-type">
                <select
                  id="cash-type"
                  className={selectClassName}
                  value={cashForm.type}
                  onChange={(event) =>
                    setCashForm((f) => ({
                      ...f,
                      type: event.target.value as "CASH_IN" | "CASH_OUT",
                    }))
                  }
                >
                  <option value="CASH_IN">Kas Masuk</option>
                  <option value="CASH_OUT">Kas Keluar</option>
                </select>
              </FormField>
              <FormField label="Nominal" htmlFor="cash-amount">
                <Input
                  id="cash-amount"
                  type="number"
                  min="0"
                  value={cashForm.amount}
                  onChange={(event) =>
                    setCashForm((f) => ({
                      ...f,
                      amount: event.target.value,
                    }))
                  }
                  required
                />
              </FormField>
            </div>
            <FormField label="Alasan" htmlFor="cash-reason">
              <Input
                id="cash-reason"
                value={cashForm.reason}
                onChange={(event) =>
                  setCashForm((f) => ({ ...f, reason: event.target.value }))
                }
                required
              />
            </FormField>
            <FormField label="Catatan (opsional)" htmlFor="cash-notes">
              <Input
                id="cash-notes"
                value={cashForm.notes}
                onChange={(event) =>
                  setCashForm((f) => ({ ...f, notes: event.target.value }))
                }
              />
            </FormField>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCashDialogOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={addCashMovement.isPending}>
                {addCashMovement.isPending ? "Menyimpan..." : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={closeShiftOpen} onOpenChange={setCloseShiftOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tutup Shift</DialogTitle>
            <DialogDescription>
              Kas seharusnya {formatRupiah(Number(shift?.expectedCash ?? "0"))}.
              Masukkan kas aktual yang dihitung.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!shift) return;
              closeShift.mutate({
                merchantId,
                shiftId: shift.id,
                actualCash,
                notes: closeNotes || undefined,
              });
            }}
          >
            <FormField label="Kas aktual" htmlFor="actual-cash">
              <Input
                id="actual-cash"
                type="number"
                min="0"
                value={actualCash}
                onChange={(event) => setActualCash(event.target.value)}
                required
              />
            </FormField>
            <FormField label="Catatan (opsional)" htmlFor="close-notes">
              <Input
                id="close-notes"
                value={closeNotes}
                onChange={(event) => setCloseNotes(event.target.value)}
              />
            </FormField>
            {actualCash && shift && (
              <Alert
                variant={
                  Number(actualCash) === Number(shift.expectedCash)
                    ? "success"
                    : "warning"
                }
              >
                <AlertDescription>
                  Selisih:{" "}
                  {formatRupiah(
                    Number(actualCash) - Number(shift.expectedCash ?? "0"),
                  )}
                </AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCloseShiftOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={closeShift.isPending}>
                {closeShift.isPending ? "Menutup..." : "Tutup Shift"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

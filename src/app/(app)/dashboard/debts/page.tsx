"use client";

import { useState } from "react";
import { toast } from "sonner";

import { DataTable } from "~/components/app/data-table";
import { FormField, selectClassName } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { StatCard } from "~/components/app/stat-card";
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
import { formatRupiah } from "~/lib/format";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

export default function DebtsPage() {
  const { merchantId, can } = useActiveMerchant();
  const utils = api.useUtils();
  const [selectedDebtId, setSelectedDebtId] = useState<string | null>(null);
  const [payment, setPayment] = useState({
    amount: "",
    paymentMethodId: "",
    notes: "",
  });

  const debts = api.debt.list.useQuery(
    { merchantId: merchantId ?? "", page: 1, pageSize: 50 },
    { enabled: Boolean(merchantId) },
  );
  const methods = api.catalog.listPaymentMethods.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );

  const payDebt = api.debt.pay.useMutation({
    onSuccess: async () => {
      toast.success("Pembayaran piutang dicatat");
      setPayment({ amount: "", paymentMethodId: "", notes: "" });
      setSelectedDebtId(null);
      await utils.debt.list.invalidate();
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

  const selectedDebt = debts.data?.items.find(
    (debt) => debt.id === selectedDebtId,
  );
  const items = debts.data?.items ?? [];
  const outstanding = items
    .filter((debt) => debt.status === "OPEN" || debt.status === "PARTIAL")
    .reduce((sum, debt) => sum + Number(debt.remainingAmount), 0);
  const openCount = items.filter(
    (debt) => debt.status === "OPEN" || debt.status === "PARTIAL",
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Piutang"
        description="Kelola sisa piutang pelanggan dan catat pembayaran."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          label="Total sisa piutang"
          value={formatRupiah(outstanding)}
        />
        <StatCard label="Piutang aktif" value={openCount} />
      </div>

      <DataTable
        loading={debts.isLoading}
        rows={items}
        rowKey={(debt) => debt.id}
        empty="Belum ada piutang."
        columns={[
          {
            key: "receipt",
            header: "Struk",
            cell: (debt) => (
              <span className="font-mono text-xs">{debt.receiptNo}</span>
            ),
          },
          {
            key: "customer",
            header: "Pelanggan",
            cell: (debt) => (
              <div>
                <p className="font-medium">{debt.customerName}</p>
                {debt.customerPhone && (
                  <p className="text-xs text-muted-foreground">
                    {debt.customerPhone}
                  </p>
                )}
              </div>
            ),
          },
          {
            key: "original",
            header: "Awal",
            className: "text-right",
            cell: (debt) => (
              <span className="tabular-nums">
                {formatRupiah(Number(debt.originalAmount))}
              </span>
            ),
          },
          {
            key: "remaining",
            header: "Sisa",
            className: "text-right",
            cell: (debt) => (
              <span className="font-medium tabular-nums">
                {formatRupiah(Number(debt.remainingAmount))}
              </span>
            ),
          },
          {
            key: "status",
            header: "Status",
            cell: (debt) => <StatusBadge status={debt.status} />,
          },
          {
            key: "actions",
            header: "",
            className: "text-right",
            cell: (debt) =>
              can("debt.manage") &&
              (debt.status === "OPEN" || debt.status === "PARTIAL") ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSelectedDebtId(debt.id);
                    setPayment({
                      amount: debt.remainingAmount,
                      paymentMethodId: "",
                      notes: "",
                    });
                  }}
                >
                  Bayar
                </Button>
              ) : null,
          },
        ]}
      />

      <Dialog
        open={Boolean(selectedDebtId)}
        onOpenChange={(open) => !open && setSelectedDebtId(null)}
      >
        <DialogContent>
          {selectedDebt && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Bayar Piutang {selectedDebt.receiptNo}
                </DialogTitle>
                <DialogDescription>
                  {selectedDebt.customerName} · sisa{" "}
                  {formatRupiah(Number(selectedDebt.remainingAmount))}
                </DialogDescription>
              </DialogHeader>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  payDebt.mutate({
                    merchantId,
                    outletId: selectedDebt.outletId,
                    debtId: selectedDebt.id,
                    amount: payment.amount,
                    paymentMethodId: payment.paymentMethodId,
                    notes: payment.notes || undefined,
                  });
                }}
              >
                <FormField label="Nominal" htmlFor="debt-amount">
                  <Input
                    id="debt-amount"
                    type="number"
                    min="0"
                    value={payment.amount}
                    onChange={(event) =>
                      setPayment((p) => ({
                        ...p,
                        amount: event.target.value,
                      }))
                    }
                    required
                  />
                </FormField>
                <FormField label="Metode bayar" htmlFor="debt-method">
                  <select
                    id="debt-method"
                    className={selectClassName}
                    value={payment.paymentMethodId}
                    onChange={(event) =>
                      setPayment((p) => ({
                        ...p,
                        paymentMethodId: event.target.value,
                      }))
                    }
                    required
                  >
                    <option value="">Pilih metode</option>
                    {methods.data
                      ?.filter((method) => method.type !== "CREDIT")
                      .map((method) => (
                        <option key={method.id} value={method.id}>
                          {method.name}
                        </option>
                      ))}
                  </select>
                </FormField>
                <FormField label="Catatan (opsional)" htmlFor="debt-notes">
                  <Input
                    id="debt-notes"
                    value={payment.notes}
                    onChange={(event) =>
                      setPayment((p) => ({
                        ...p,
                        notes: event.target.value,
                      }))
                    }
                  />
                </FormField>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSelectedDebtId(null)}
                  >
                    Batal
                  </Button>
                  <Button type="submit" disabled={payDebt.isPending}>
                    {payDebt.isPending ? "Menyimpan..." : "Simpan Pembayaran"}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

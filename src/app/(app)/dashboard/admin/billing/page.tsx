"use client";

import { useState } from "react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { formatRupiah } from "~/lib/format";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

export default function AdminBillingPage() {
  const { me } = useActiveMerchant();
  const utils = api.useUtils();
  const isAdmin = me.data?.user.isPlatformAdmin ?? false;

  const [verifyId, setVerifyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{
    id: string;
    invoiceNo: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [planTarget, setPlanTarget] = useState<{
    merchantId: string;
    merchantName: string;
    currentPlanId: string | null;
  } | null>(null);
  const [planForm, setPlanForm] = useState({
    planId: "",
    status: "ACTIVE" as
      "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "EXPIRED",
    billingCycle: "MONTHLY" as "MONTHLY" | "YEARLY",
  });

  const payments = api.billing.admin.listPayments.useQuery(
    { page: 1, pageSize: 50 },
    { enabled: isAdmin },
  );
  const merchants = api.billing.admin.listMerchants.useQuery(
    { page: 1, pageSize: 50 },
    { enabled: isAdmin },
  );
  const plans = api.billing.getPlans.useQuery(undefined, { enabled: isAdmin });

  const verifyPayment = api.billing.admin.verifyPayment.useMutation({
    onSuccess: async () => {
      toast.success("Pembayaran diverifikasi");
      setVerifyId(null);
      await utils.billing.admin.listPayments.invalidate();
      await utils.billing.admin.listMerchants.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const rejectPayment = api.billing.admin.rejectPayment.useMutation({
    onSuccess: async () => {
      toast.success("Pembayaran ditolak");
      setRejectTarget(null);
      setRejectReason("");
      await utils.billing.admin.listPayments.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const changePlan = api.billing.admin.changePlan.useMutation({
    onSuccess: async () => {
      toast.success("Plan merchant diperbarui");
      setPlanTarget(null);
      await utils.billing.admin.listMerchants.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  if (me.isLoading) {
    return <div className="h-32 animate-pulse rounded-xl bg-muted" />;
  }
  if (!isAdmin) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Halaman ini hanya untuk admin platform.
      </div>
    );
  }

  const pendingCount =
    payments.data?.items.filter((payment) => payment.status === "PENDING")
      .length ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Billing"
        description="Verifikasi pembayaran manual dan kelola langganan merchant."
      />

      <Tabs defaultValue="payments">
        <TabsList>
          <TabsTrigger value="payments">
            Pembayaran ({payments.data?.total ?? 0})
          </TabsTrigger>
          <TabsTrigger value="merchants">
            Merchant ({merchants.data?.total ?? 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="payments" className="space-y-4">
          {pendingCount > 0 && (
            <p className="text-sm text-muted-foreground">
              {pendingCount} pembayaran menunggu verifikasi.
            </p>
          )}
          <DataTable
            loading={payments.isLoading}
            rows={payments.data?.items}
            rowKey={(payment) => payment.id}
            empty="Belum ada pembayaran."
            columns={[
              {
                key: "merchant",
                header: "Merchant / Invoice",
                cell: (payment) => (
                  <div>
                    <p className="font-medium">{payment.merchantName}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {payment.invoiceNo}
                    </p>
                  </div>
                ),
              },
              {
                key: "plan",
                header: "Plan",
                cell: (payment) => (
                  <div>
                    <p>{payment.planName}</p>
                    <p className="text-xs text-muted-foreground">
                      {payment.billingCycle}
                    </p>
                  </div>
                ),
              },
              {
                key: "amount",
                header: "Nominal",
                className: "text-right",
                cell: (payment) => (
                  <span className="font-medium tabular-nums">
                    {formatRupiah(Number(payment.amount))}
                  </span>
                ),
              },
              {
                key: "ref",
                header: "Referensi",
                cell: (payment) => (
                  <div className="space-y-0.5 text-xs">
                    <p>{payment.referenceNo ?? "-"}</p>
                    {payment.proofUrl && (
                      <a
                        href={payment.proofUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline"
                      >
                        Lihat bukti
                      </a>
                    )}
                  </div>
                ),
              },
              {
                key: "status",
                header: "Status",
                cell: (payment) => <StatusBadge status={payment.status} />,
              },
              {
                key: "actions",
                header: "",
                className: "text-right",
                cell: (payment) =>
                  payment.status === "PENDING" ? (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" onClick={() => setVerifyId(payment.id)}>
                        Verifikasi
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRejectTarget({
                            id: payment.id,
                            invoiceNo: payment.invoiceNo,
                          });
                          setRejectReason("");
                        }}
                      >
                        Tolak
                      </Button>
                    </div>
                  ) : null,
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="merchants">
          <DataTable
            loading={merchants.isLoading}
            rows={merchants.data?.items}
            rowKey={(merchant) => merchant.id}
            empty="Belum ada merchant."
            columns={[
              {
                key: "merchant",
                header: "Merchant",
                cell: (merchant) => (
                  <div>
                    <p className="font-medium">{merchant.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {merchant.ownerName} · {merchant.ownerEmail}
                    </p>
                  </div>
                ),
              },
              {
                key: "plan",
                header: "Plan",
                cell: (merchant) => (
                  <div>
                    <p>{merchant.subscription?.planName ?? "FREE"}</p>
                    <p className="text-xs text-muted-foreground">
                      {merchant.subscription?.billingCycle ?? "-"}
                    </p>
                  </div>
                ),
              },
              {
                key: "status",
                header: "Status",
                cell: (merchant) => (
                  <StatusBadge
                    status={merchant.subscription?.status ?? "FREE_FALLBACK"}
                  />
                ),
              },
              {
                key: "usage",
                header: "Outlet / Member",
                cell: (merchant) => `${merchant.outlets} / ${merchant.members}`,
              },
              {
                key: "actions",
                header: "",
                className: "text-right",
                cell: (merchant) => (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const defaultPlan =
                        plans.data?.find(
                          (plan) => plan.id === merchant.subscription?.planId,
                        ) ?? plans.data?.[0];
                      setPlanTarget({
                        merchantId: merchant.id,
                        merchantName: merchant.name,
                        currentPlanId: merchant.subscription?.planId ?? null,
                      });
                      setPlanForm({
                        planId: defaultPlan?.id ?? "",
                        status: "ACTIVE",
                        billingCycle: "MONTHLY",
                      });
                    }}
                  >
                    Ubah Plan
                  </Button>
                ),
              },
            ]}
          />
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={Boolean(verifyId)}
        onOpenChange={(open) => !open && setVerifyId(null)}
        title="Verifikasi pembayaran?"
        description="Invoice akan ditandai lunas dan langganan merchant diaktifkan/diperpanjang."
        confirmLabel="Verifikasi"
        destructive={false}
        onConfirm={() => {
          if (verifyId) verifyPayment.mutate({ paymentId: verifyId });
        }}
      />

      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => !open && setRejectTarget(null)}
      >
        <DialogContent>
          {rejectTarget && (
            <>
              <DialogHeader>
                <DialogTitle>Tolak Pembayaran</DialogTitle>
                <DialogDescription>
                  Invoice {rejectTarget.invoiceNo} tetap terbuka setelah
                  penolakan.
                </DialogDescription>
              </DialogHeader>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  rejectPayment.mutate({
                    paymentId: rejectTarget.id,
                    reason: rejectReason,
                  });
                }}
              >
                <FormField label="Alasan penolakan" htmlFor="reject-reason">
                  <Input
                    id="reject-reason"
                    value={rejectReason}
                    onChange={(event) => setRejectReason(event.target.value)}
                    required
                  />
                </FormField>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setRejectTarget(null)}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    variant="destructive"
                    disabled={rejectPayment.isPending}
                  >
                    Tolak
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(planTarget)}
        onOpenChange={(open) => !open && setPlanTarget(null)}
      >
        <DialogContent>
          {planTarget && (
            <>
              <DialogHeader>
                <DialogTitle>Ubah Plan {planTarget.merchantName}</DialogTitle>
                <DialogDescription>
                  Perubahan langsung berlaku dan dicatat di audit log.
                </DialogDescription>
              </DialogHeader>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  changePlan.mutate({
                    merchantId: planTarget.merchantId,
                    planId: planForm.planId,
                    status: planForm.status,
                    billingCycle: planForm.billingCycle,
                  });
                }}
              >
                <FormField label="Plan" htmlFor="admin-plan">
                  <select
                    id="admin-plan"
                    className={selectClassName}
                    value={planForm.planId}
                    onChange={(event) =>
                      setPlanForm((f) => ({
                        ...f,
                        planId: event.target.value,
                      }))
                    }
                    required
                  >
                    <option value="">Pilih plan</option>
                    {plans.data?.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name} ({plan.code})
                      </option>
                    ))}
                  </select>
                </FormField>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Status" htmlFor="admin-status">
                    <select
                      id="admin-status"
                      className={selectClassName}
                      value={planForm.status}
                      onChange={(event) =>
                        setPlanForm((f) => ({
                          ...f,
                          status: event.target.value as typeof f.status,
                        }))
                      }
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="TRIALING">TRIALING</option>
                      <option value="PAST_DUE">PAST_DUE</option>
                      <option value="CANCELED">CANCELED</option>
                      <option value="EXPIRED">EXPIRED</option>
                    </select>
                  </FormField>
                  <FormField label="Siklus" htmlFor="admin-cycle">
                    <select
                      id="admin-cycle"
                      className={selectClassName}
                      value={planForm.billingCycle}
                      onChange={(event) =>
                        setPlanForm((f) => ({
                          ...f,
                          billingCycle: event.target.value as
                            "MONTHLY" | "YEARLY",
                        }))
                      }
                    >
                      <option value="MONTHLY">Bulanan</option>
                      <option value="YEARLY">Tahunan</option>
                    </select>
                  </FormField>
                </div>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPlanTarget(null)}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    disabled={changePlan.isPending || !planForm.planId}
                  >
                    Simpan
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

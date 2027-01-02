"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, CreditCard, Landmark } from "lucide-react";
import { toast } from "sonner";

import { DataTable } from "~/components/app/data-table";
import { FormField, selectClassName } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { StatCard } from "~/components/app/stat-card";
import { StatusBadge } from "~/components/app/status-badge";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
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
import { Textarea } from "~/components/ui/textarea";
import { formatRupiah } from "~/lib/format";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

type PayTarget = {
  invoiceId: string;
  invoiceNo: string;
  total: string;
};

type InvoiceResult = {
  invoiceId: string;
  invoiceNo: string;
  total: string;
  dueAt: Date;
  planName: string;
  billingCycle: string;
  instructions: Record<string, string>;
};

export default function BillingPage() {
  const { merchantId, can } = useActiveMerchant();
  const utils = api.useUtils();

  const [selectedPlan, setSelectedPlan] = useState<{
    id: string;
    name: string;
    priceMonthly: string;
    priceYearly: string | null;
  } | null>(null);
  const [cycle, setCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [invoiceResult, setInvoiceResult] = useState<InvoiceResult | null>(
    null,
  );
  const [payTarget, setPayTarget] = useState<PayTarget | null>(null);
  const [paymentForm, setPaymentForm] = useState({
    referenceNo: "",
    notes: "",
    file: null as File | null,
  });

  const enabled = Boolean(merchantId) && can("billing.view");

  const plans = api.billing.getPlans.useQuery(undefined, { enabled });
  const subscription = api.billing.getSubscription.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled },
  );
  const invoices = api.billing.listInvoices.useQuery(
    { merchantId: merchantId ?? "", page: 1, pageSize: 20 },
    { enabled },
  );

  const createInvoice = api.billing.createInvoice.useMutation({
    onSuccess: async (data) => {
      setSelectedPlan(null);
      setInvoiceResult({
        invoiceId: data.invoiceId,
        invoiceNo: data.invoiceNo,
        total: data.total,
        dueAt: new Date(data.dueAt),
        planName: data.planName,
        billingCycle: data.billingCycle,
        instructions: data.instructions,
      });
      await utils.billing.listInvoices.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const uploadProof = api.billing.uploadProof.useMutation();
  const submitPayment = api.billing.submitManualPayment.useMutation({
    onSuccess: async () => {
      toast.success("Bukti pembayaran dikirim, menunggu verifikasi admin");
      setPayTarget(null);
      setPaymentForm({ referenceNo: "", notes: "", file: null });
      await utils.billing.listInvoices.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const createCheckout = api.billing.createCheckout.useMutation({
    onSuccess: (data) => {
      window.location.href = data.checkoutUrl;
    },
    onError: (error) => toast.error(error.message),
  });

  const cancelPending = api.billing.cancelPendingPayment.useMutation({
    onSuccess: async () => {
      toast.success("Pembayaran pending dibatalkan");
      await utils.billing.listInvoices.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const syncPayment = api.billing.syncPayment.useMutation({
    onSuccess: async (data) => {
      toast.success(`Status Midtrans: ${data.transactionStatus}`);
      await utils.billing.listInvoices.invalidate();
      await utils.billing.getSubscription.invalidate();
      await utils.billing.getPlans.invalidate();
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
  if (!can("billing.view")) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Anda tidak memiliki izin melihat billing.
      </div>
    );
  }

  const overview = subscription.data;
  const featureLimit = (code: string) =>
    overview?.plan.features.find((feature) => feature.code === code)
      ?.limitValue ?? null;

  const usageRows = overview
    ? [
        {
          label: "Outlet",
          used: overview.usage.outlets,
          limit: featureLimit("outlet_limit"),
        },
        {
          label: "Member aktif",
          used: overview.usage.members,
          limit: featureLimit("member_limit"),
        },
        {
          label: "Transaksi bulan ini",
          used: overview.usage.salesThisMonth,
          limit: featureLimit("sale_monthly_limit"),
        },
      ]
    : [];

  const submitPaymentHandler = async () => {
    if (!payTarget) return;
    let proofUrl: string | undefined;
    if (paymentForm.file) {
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(new Error("Gagal membaca file"));
        reader.readAsDataURL(paymentForm.file!);
      });
      const uploaded = await uploadProof.mutateAsync({
        merchantId,
        base64: dataUrl,
        mimeType: paymentForm.file.type,
      });
      proofUrl = uploaded.proofUrl;
    }
    await submitPayment.mutateAsync({
      merchantId,
      invoiceId: payTarget.invoiceId,
      referenceNo: paymentForm.referenceNo,
      proofUrl,
      notes: paymentForm.notes || undefined,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing & Langganan"
        description="Kelola plan, pantau pemakaian, dan kirim bukti pembayaran transfer."
      />

      {overview && (!overview.isWritable || overview.isFallback) && (
        <Alert
          variant={
            overview.blockReason === "PAST_DUE" ? "destructive" : "warning"
          }
        >
          <AlertDescription>
            {overview.blockReason === "PAST_DUE"
              ? "Langganan melewati masa tenggang. Transaksi baru diblokir sampai pembayaran diverifikasi atau downgrade ke Free."
              : overview.isFallback
                ? `Anda menggunakan plan ${overview.plan.name} (fallback). Upgrade untuk membuka fitur lengkap.`
                : "Merchant sedang ditangguhkan."}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Plan aktif"
          value={overview?.plan.name ?? "-"}
          hint={
            overview?.periodEnd
              ? `Berlaku sampai ${new Date(overview.periodEnd).toLocaleDateString("id-ID")}`
              : "Tanpa batas periode"
          }
          icon={<Landmark className="size-4" />}
        />
        <StatCard
          label="Status"
          value={<StatusBadge status={overview?.status ?? "FREE_FALLBACK"} />}
          hint={
            overview?.billingCycle
              ? `Siklus ${overview.billingCycle === "YEARLY" ? "Tahunan" : "Bulanan"}`
              : undefined
          }
        />
        <StatCard
          label="Outlet / Member"
          value={`${overview?.usage.outlets ?? 0} / ${overview?.usage.members ?? 0}`}
          hint={`Batas ${featureLimit("outlet_limit") ?? "∞"} outlet, ${featureLimit("member_limit") ?? "∞"} member`}
          icon={<CreditCard className="size-4" />}
        />
        <StatCard
          label="Transaksi bulan ini"
          value={overview?.usage.salesThisMonth ?? 0}
          hint={`Batas ${featureLimit("sale_monthly_limit") ?? "∞"} transaksi`}
        />
      </div>

      {usageRows.length > 0 && (
        <Card className="py-4">
          <CardContent className="grid gap-4 px-4 sm:grid-cols-3">
            {usageRows.map((row) => {
              const percent =
                row.limit === null
                  ? 0
                  : Math.min(100, Math.round((row.used / row.limit) * 100));
              return (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">{row.label}</span>
                    <span className="font-medium tabular-nums">
                      {row.used} / {row.limit ?? "∞"}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={
                        percent >= 100
                          ? "h-full rounded-full bg-destructive"
                          : percent >= 80
                            ? "h-full rounded-full bg-warning"
                            : "h-full rounded-full bg-primary"
                      }
                      style={{
                        width: `${row.limit === null ? 100 : percent}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <div>
        <h2 className="mb-3 text-lg font-semibold">Pilihan Plan</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {plans.data?.map((plan) => {
            const current = overview?.plan.code === plan.code;
            const price =
              plan.code === "FREE"
                ? "Gratis"
                : `${formatRupiah(Number(plan.priceMonthly))}/bulan`;
            return (
              <Card
                key={plan.id}
                className={current ? "border-primary ring-1 ring-primary" : ""}
              >
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{plan.name}</CardTitle>
                    {current && <Badge>Plan saat ini</Badge>}
                  </div>
                  <CardDescription>{plan.description}</CardDescription>
                  <p className="text-2xl font-semibold">{price}</p>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-4">
                  <ul className="space-y-1.5 text-sm">
                    {plan.features.map((feature) => (
                      <li
                        key={feature.code}
                        className={
                          feature.enabled
                            ? "flex items-center gap-2"
                            : "flex items-center gap-2 text-muted-foreground"
                        }
                      >
                        <Check className="size-3.5 shrink-0" />
                        {feature.name}
                        {feature.limitValue !== null && (
                          <span className="text-xs text-muted-foreground">
                            ({feature.limitValue}
                            {feature.unit ? ` ${feature.unit}` : ""})
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                  {plan.code !== "FREE" &&
                    !current &&
                    can("billing.manage") && (
                      <Button
                        onClick={() => {
                          setSelectedPlan({
                            id: plan.id,
                            name: plan.name,
                            priceMonthly: plan.priceMonthly,
                            priceYearly: plan.priceYearly,
                          });
                          setCycle("MONTHLY");
                        }}
                      >
                        Pilih Plan
                      </Button>
                    )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Invoice</CardTitle>
          <CardDescription>
            Invoice terbuka dapat dibayar via transfer manual.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-4">
          <DataTable
            loading={invoices.isLoading}
            rows={invoices.data?.items}
            rowKey={(invoice) => invoice.id}
            empty="Belum ada invoice."
            columns={[
              {
                key: "invoiceNo",
                header: "Invoice",
                cell: (invoice) => (
                  <div>
                    <p className="font-mono text-xs font-medium">
                      {invoice.invoiceNo}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {invoice.planName} · {invoice.billingCycle}
                    </p>
                  </div>
                ),
              },
              {
                key: "total",
                header: "Total",
                className: "text-right",
                cell: (invoice) => (
                  <span className="font-medium tabular-nums">
                    {formatRupiah(Number(invoice.total))}
                  </span>
                ),
              },
              {
                key: "due",
                header: "Jatuh tempo",
                cell: (invoice) => (
                  <span className="text-xs">
                    {new Date(invoice.dueAt).toLocaleDateString("id-ID")}
                  </span>
                ),
              },
              {
                key: "status",
                header: "Status",
                cell: (invoice) => <StatusBadge status={invoice.status} />,
              },
              {
                key: "actions",
                header: "",
                className: "text-right",
                cell: (invoice) =>
                  invoice.status === "OPEN" &&
                  can("billing.manage") &&
                  invoice.payments.length === 0 ? (
                    <div className="flex justify-end gap-2">
                      {overview?.gateways.midtrans && (
                        <Button
                          size="sm"
                          disabled={createCheckout.isPending}
                          onClick={() =>
                            createCheckout.mutate({
                              merchantId,
                              invoiceId: invoice.id,
                            })
                          }
                        >
                          {createCheckout.isPending
                            ? "Membuka..."
                            : "Bayar Online"}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setPayTarget({
                            invoiceId: invoice.id,
                            invoiceNo: invoice.invoiceNo,
                            total: invoice.total,
                          });
                          setPaymentForm({
                            referenceNo: "",
                            notes: "",
                            file: null,
                          });
                        }}
                      >
                        Submit Pembayaran
                      </Button>
                    </div>
                  ) : invoice.payments[0] ? (
                    <div className="flex flex-col items-end gap-1.5">
                      <StatusBadge status={invoice.payments[0].status} />
                      {invoice.payments[0].status === "PENDING" &&
                        can("billing.manage") && (
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {invoice.payments[0].provider === "MIDTRANS" &&
                              overview?.gateways.midtrans && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={syncPayment.isPending}
                                  onClick={() =>
                                    syncPayment.mutate({
                                      merchantId,
                                      invoiceId: invoice.id,
                                    })
                                  }
                                >
                                  Cek Status
                                </Button>
                              )}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive"
                              disabled={cancelPending.isPending}
                              onClick={() =>
                                cancelPending.mutate({
                                  merchantId,
                                  paymentId: invoice.payments[0]!.id,
                                })
                              }
                            >
                              Batalkan
                            </Button>
                          </div>
                        )}
                    </div>
                  ) : null,
              },
            ]}
          />
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(selectedPlan)}
        onOpenChange={(open) => !open && setSelectedPlan(null)}
      >
        <DialogContent>
          {selectedPlan && (
            <>
              <DialogHeader>
                <DialogTitle>Pilih {selectedPlan.name}</DialogTitle>
                <DialogDescription>
                  Pilih siklus penagihan. Invoice akan dibuat dan menunggu
                  pembayaran transfer.
                </DialogDescription>
              </DialogHeader>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  createInvoice.mutate({
                    merchantId,
                    planId: selectedPlan.id,
                    billingCycle: cycle,
                  });
                }}
              >
                <FormField label="Siklus" htmlFor="billing-cycle">
                  <select
                    id="billing-cycle"
                    className={selectClassName}
                    value={cycle}
                    onChange={(event) =>
                      setCycle(event.target.value as "MONTHLY" | "YEARLY")
                    }
                  >
                    <option value="MONTHLY">
                      Bulanan —{" "}
                      {formatRupiah(Number(selectedPlan.priceMonthly))}
                    </option>
                    {selectedPlan.priceYearly && (
                      <option value="YEARLY">
                        Tahunan —{" "}
                        {formatRupiah(Number(selectedPlan.priceYearly))}
                      </option>
                    )}
                  </select>
                </FormField>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSelectedPlan(null)}
                  >
                    Batal
                  </Button>
                  <Button type="submit" disabled={createInvoice.isPending}>
                    {createInvoice.isPending ? "Membuat..." : "Buat Invoice"}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(invoiceResult)}
        onOpenChange={(open) => !open && setInvoiceResult(null)}
      >
        <DialogContent>
          {invoiceResult && (
            <>
              <DialogHeader>
                <DialogTitle>Instruksi Pembayaran</DialogTitle>
                <DialogDescription>
                  Invoice {invoiceResult.invoiceNo} ({invoiceResult.planName})
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2 rounded-lg border bg-muted/30 p-4 text-sm">
                <p>
                  <span className="text-muted-foreground">Total: </span>
                  <span className="font-semibold">
                    {formatRupiah(Number(invoiceResult.total))}
                  </span>
                </p>
                {invoiceResult.instructions.bankName && (
                  <p>
                    <span className="text-muted-foreground">Bank: </span>
                    {invoiceResult.instructions.bankName}
                  </p>
                )}
                {invoiceResult.instructions.accountNumber && (
                  <p>
                    <span className="text-muted-foreground">
                      No. rekening:{" "}
                    </span>
                    {invoiceResult.instructions.accountNumber}
                  </p>
                )}
                {invoiceResult.instructions.accountName && (
                  <p>
                    <span className="text-muted-foreground">Atas nama: </span>
                    {invoiceResult.instructions.accountName}
                  </p>
                )}
                {invoiceResult.instructions.instructions && (
                  <p className="text-muted-foreground">
                    {invoiceResult.instructions.instructions}
                  </p>
                )}
                <p>
                  <span className="text-muted-foreground">Batas bayar: </span>
                  {new Date(invoiceResult.dueAt).toLocaleDateString("id-ID")}
                </p>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  onClick={() => {
                    setPayTarget({
                      invoiceId: invoiceResult.invoiceId,
                      invoiceNo: invoiceResult.invoiceNo,
                      total: invoiceResult.total,
                    });
                    setPaymentForm({ referenceNo: "", notes: "", file: null });
                    setInvoiceResult(null);
                  }}
                >
                  Submit Bukti Pembayaran
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(payTarget)}
        onOpenChange={(open) => !open && setPayTarget(null)}
      >
        <DialogContent>
          {payTarget && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Submit Pembayaran {payTarget.invoiceNo}
                </DialogTitle>
                <DialogDescription>
                  Total {formatRupiah(Number(payTarget.total))}
                </DialogDescription>
              </DialogHeader>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitPaymentHandler().catch((error: unknown) =>
                    toast.error(
                      error instanceof Error
                        ? error.message
                        : "Gagal mengirim bukti pembayaran",
                    ),
                  );
                }}
              >
                <FormField label="Nomor referensi / mutasi" htmlFor="pay-ref">
                  <Input
                    id="pay-ref"
                    value={paymentForm.referenceNo}
                    onChange={(event) =>
                      setPaymentForm((f) => ({
                        ...f,
                        referenceNo: event.target.value,
                      }))
                    }
                    required
                  />
                </FormField>
                <FormField label="Bukti transfer (opsional)" htmlFor="pay-file">
                  <Input
                    id="pay-file"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    onChange={(event) =>
                      setPaymentForm((f) => ({
                        ...f,
                        file: event.target.files?.[0] ?? null,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Catatan (opsional)" htmlFor="pay-notes">
                  <Textarea
                    id="pay-notes"
                    value={paymentForm.notes}
                    onChange={(event) =>
                      setPaymentForm((f) => ({
                        ...f,
                        notes: event.target.value,
                      }))
                    }
                  />
                </FormField>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPayTarget(null)}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    disabled={submitPayment.isPending || uploadProof.isPending}
                  >
                    {submitPayment.isPending ? "Mengirim..." : "Kirim Bukti"}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      {overview && !overview.isWritable && (
        <p className="text-center text-xs text-muted-foreground">
          Butuh bantuan?{" "}
          <Link href="/dashboard/settings" className="underline">
            Hubungi admin merchant
          </Link>
        </p>
      )}
    </div>
  );
}

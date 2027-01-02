"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";

import { Button } from "~/components/ui/button";
import { api } from "~/trpc/react";
import { formatRupiah } from "~/lib/format";

export default function ReceiptPage() {
  const params = useParams<{ saleId: string }>();
  const receipt = api.sales.receipt.useQuery({ saleId: params.saleId });

  if (receipt.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Memuat struk...
      </div>
    );
  }

  if (receipt.error || !receipt.data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-4 text-sm text-muted-foreground">
        <p>{receipt.error?.message ?? "Struk tidak ditemukan."}</p>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/sales">Kembali</Link>
        </Button>
      </div>
    );
  }

  const { sale, merchant, outlet } = receipt.data;
  const timezone = merchant?.timezone ?? "Asia/Jakarta";
  const soldAt = new Date(sale.soldAt).toLocaleString("id-ID", {
    timeZone: timezone,
  });

  return (
    <div className="min-h-screen bg-muted/40 py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-3 flex w-full max-w-[80mm] items-center justify-between gap-2 px-2 print:hidden">
        <Button asChild variant="ghost" size="sm">
          <Link href="/dashboard/sales">
            <ArrowLeft className="size-4" />
            Kembali
          </Link>
        </Button>
        <Button size="sm" onClick={() => window.print()}>
          <Printer className="size-4" />
          Cetak / Simpan PDF
        </Button>
      </div>

      <div className="mx-auto w-full max-w-[80mm] bg-white px-4 py-3 font-mono text-[11px] leading-relaxed text-black shadow-sm print:shadow-none">
        <div className="text-center">
          <p className="text-sm font-bold">{merchant?.name ?? "Kasirium"}</p>
          {merchant?.address && <p>{merchant.address}</p>}
          {merchant?.phone && <p>Telp: {merchant.phone}</p>}
          {outlet && (
            <p>
              {outlet.name} ({outlet.code})
            </p>
          )}
        </div>

        <div className="my-2 border-t border-dashed border-black" />

        <div className="space-y-0.5">
          <div className="flex justify-between">
            <span>No. Struk</span>
            <span>{sale.receiptNo}</span>
          </div>
          <div className="flex justify-between">
            <span>Tanggal</span>
            <span>{soldAt}</span>
          </div>
          <div className="flex justify-between">
            <span>Kasir</span>
            <span>{sale.cashierName}</span>
          </div>
          {sale.customerName && (
            <div className="flex justify-between">
              <span>Pelanggan</span>
              <span>{sale.customerName}</span>
            </div>
          )}
        </div>

        <div className="my-2 border-t border-dashed border-black" />

        <div className="space-y-1">
          {sale.items.map((item) => (
            <div key={item.id}>
              <p>{item.productName}</p>
              <div className="flex justify-between">
                <span>
                  {item.qty} x {formatRupiah(Number(item.unitPrice))}
                </span>
                <span>{formatRupiah(Number(item.lineTotal))}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="my-2 border-t border-dashed border-black" />

        <div className="space-y-0.5">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{formatRupiah(Number(sale.subtotal))}</span>
          </div>
          {Number(sale.discountTotal) > 0 && (
            <div className="flex justify-between">
              <span>Diskon</span>
              <span>-{formatRupiah(Number(sale.discountTotal))}</span>
            </div>
          )}
          {Number(sale.taxTotal) > 0 && (
            <div className="flex justify-between">
              <span>Pajak</span>
              <span>{formatRupiah(Number(sale.taxTotal))}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-black pt-1 text-xs font-bold">
            <span>TOTAL</span>
            <span>{formatRupiah(Number(sale.total))}</span>
          </div>
        </div>

        <div className="my-2 border-t border-dashed border-black" />

        <div className="space-y-0.5">
          {sale.payments.map((payment) => (
            <div key={payment.id}>
              <div className="flex justify-between">
                <span>
                  {payment.paymentMethodName}
                  {payment.direction === "REFUND" ? " (Refund)" : ""}
                </span>
                <span>{formatRupiah(Number(payment.amount))}</span>
              </div>
              {payment.tenderedAmount && Number(payment.tenderedAmount) > 0 && (
                <div className="flex justify-between text-[10px]">
                  <span>Tunai diterima</span>
                  <span>{formatRupiah(Number(payment.tenderedAmount))}</span>
                </div>
              )}
              {Number(payment.changeAmount) > 0 && (
                <div className="flex justify-between text-[10px]">
                  <span>Kembalian</span>
                  <span>{formatRupiah(Number(payment.changeAmount))}</span>
                </div>
              )}
            </div>
          ))}
          {sale.debt && (
            <div className="flex justify-between">
              <span>Piutang</span>
              <span>
                {formatRupiah(Number(sale.debt.remainingAmount))} (
                {sale.debt.status})
              </span>
            </div>
          )}
          <div className="flex justify-between">
            <span>Status</span>
            <span>{sale.status}</span>
          </div>
        </div>

        {merchant?.receiptFooter && (
          <>
            <div className="my-2 border-t border-dashed border-black" />
            <p className="text-center whitespace-pre-line">
              {merchant.receiptFooter}
            </p>
          </>
        )}

        <p className="mt-3 text-center text-[10px]">Terima kasih</p>
      </div>
    </div>
  );
}

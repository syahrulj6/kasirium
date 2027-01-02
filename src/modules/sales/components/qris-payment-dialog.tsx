"use client";

import Image from "next/image";
import { useEffect } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { formatRupiah } from "~/lib/format";
import { api } from "~/trpc/react";

export function QrisPaymentDialog({
  open,
  merchantId,
  outletId,
  saleId,
  receiptNo,
  total,
  qrUrl,
  expiresAt,
  onPaid,
  onClose,
}: {
  open: boolean;
  merchantId: string;
  outletId: string;
  saleId: string | null;
  receiptNo: string;
  total: string;
  qrUrl: string | null;
  expiresAt: string | null;
  onPaid: (saleId: string) => void | Promise<void>;
  onClose: () => void;
}) {
  const utils = api.useUtils();
  const cancel = api.sales.cancelPendingPayment.useMutation({
    onSuccess: () => {
      toast.success("Pembayaran QRIS dibatalkan");
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  useEffect(() => {
    if (!open || !saleId) return;
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const check = async () => {
      try {
        const status = await utils.sales.paymentStatus.fetch({
          merchantId,
          saleId,
        });
        if (stopped) return;
        if (status.saleStatus === "PAID") {
          stopped = true;
          if (timer) clearInterval(timer);
          await onPaid(saleId);
        } else if (
          status.saleStatus === "VOID" ||
          status.saleStatus === "REFUNDED"
        ) {
          stopped = true;
          if (timer) clearInterval(timer);
          toast.error("Pembayaran QRIS gagal atau kedaluwarsa");
          onClose();
        }
      } catch {
        // Retry on the next interval.
      }
    };

    void check();
    timer = setInterval(() => void check(), 2500);

    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
    };
  }, [open, saleId, merchantId, utils, onPaid, onClose]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) return;
    if (saleId && !cancel.isPending) {
      cancel.mutate({ merchantId, outletId, saleId });
    } else {
      onClose();
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Pembayaran QRIS</DialogTitle>
          <DialogDescription>
            Struk {receiptNo} · {formatRupiah(Number(total))}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-3">
          {qrUrl ? (
            <div className="rounded-lg border bg-white p-3">
              <Image
                src={qrUrl}
                alt="QRIS Midtrans"
                width={220}
                height={220}
                unoptimized
              />
            </div>
          ) : (
            <div className="flex size-56 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
              Menyiapkan QR...
            </div>
          )}
          <p className="animate-pulse text-sm text-muted-foreground">
            Menunggu pembayaran dari pelanggan...
          </p>
          {expiresAt && (
            <p className="text-xs text-muted-foreground">
              QR berlaku sampai{" "}
              {new Date(expiresAt).toLocaleTimeString("id-ID")}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="w-full text-destructive"
            disabled={cancel.isPending || !saleId}
            onClick={() => {
              if (saleId) {
                cancel.mutate({ merchantId, outletId, saleId });
              }
            }}
          >
            {cancel.isPending ? "Membatalkan..." : "Batalkan Pembayaran"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

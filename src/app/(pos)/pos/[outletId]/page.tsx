"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Minus, Plus, Search, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { FormField, selectClassName } from "~/components/app/form-field";
import { formatRupiah } from "~/lib/format";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";
import { cn } from "~/lib/utils";

type TenderRow = {
  paymentMethodId: string;
  amount: string;
  tenderedAmount: string;
};

const emptyTender: TenderRow = {
  paymentMethodId: "",
  amount: "",
  tenderedAmount: "",
};

export default function PosPage() {
  const params = useParams<{ outletId: string }>();
  const outletId = params.outletId;
  const { merchantId, can } = useActiveMerchant();
  const utils = api.useUtils();

  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Record<string, string>>({});
  const [customerId, setCustomerId] = useState("");
  const [discountType, setDiscountType] = useState<"PERCENT" | "AMOUNT">(
    "PERCENT",
  );
  const [discountValue, setDiscountValue] = useState("");
  const [tenders, setTenders] = useState<TenderRow[]>([{ ...emptyTender }]);
  const [receipt, setReceipt] = useState<{
    receiptNo: string;
    total: string;
    paidTotal: string;
    changeTotal: string;
    status: string;
  } | null>(null);

  const merchant = api.merchant.get.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );
  const outlets = api.merchant.outlets.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );
  const products = api.catalog.listProducts.useQuery(
    {
      merchantId: merchantId ?? "",
      search: search || undefined,
      page: 1,
      pageSize: 100,
    },
    { enabled: Boolean(merchantId) },
  );
  const customers = api.customer.list.useQuery(
    { merchantId: merchantId ?? "", page: 1, pageSize: 100 },
    { enabled: Boolean(merchantId) },
  );
  const methods = api.catalog.listPaymentMethods.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );
  const currentShift = api.shift.current.useQuery(
    { merchantId: merchantId ?? "", outletId },
    { enabled: Boolean(merchantId && outletId) },
  );

  const createSale = api.sales.create.useMutation({
    onSuccess: async (sale) => {
      setReceipt({
        receiptNo: sale.receiptNo,
        total: sale.total,
        paidTotal: sale.paidTotal,
        changeTotal: sale.changeTotal,
        status: sale.status,
      });
      setCart({});
      setDiscountValue("");
      setCustomerId("");
      setTenders([{ ...emptyTender }]);
      toast.success(`Transaksi ${sale.receiptNo} berhasil`);
      await utils.sales.list.invalidate();
      await utils.inventory.list.invalidate();
      await utils.catalog.listProducts.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const productById = useMemo(
    () =>
      new Map(
        (products.data?.items ?? []).map((product) => [product.id, product]),
      ),
    [products.data],
  );

  const cartEntries = Object.entries(cart).filter(([, qty]) => Number(qty) > 0);
  const roughTotal = cartEntries.reduce((sum, [productId, qty]) => {
    const product = productById.get(productId);
    return sum + (product ? Number(product.price) * Number(qty) : 0);
  }, 0);

  const activeOutlet = outlets.data?.find((outlet) => outlet.id === outletId);
  const shiftRequired = merchant.data?.requireShift ?? true;
  const hasShift = Boolean(currentShift.data);

  if (!merchantId) {
    return (
      <p className="text-sm text-muted-foreground">
        Belum ada merchant. Buka menu Onboarding terlebih dahulu.
      </p>
    );
  }

  if (!can("sale.create")) {
    return (
      <p className="text-sm text-muted-foreground">
        Anda tidak memiliki izin membuat penjualan.
      </p>
    );
  }

  const setQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((current) => {
        const next = { ...current };
        delete next[productId];
        return next;
      });
      return;
    }
    setCart((current) => ({ ...current, [productId]: String(qty) }));
  };

  const paymentMethodById = new Map(
    (methods.data ?? []).map((method) => [method.id, method]),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            {activeOutlet ? activeOutlet.name : "Kasir"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {hasShift
              ? `Shift aktif · modal ${formatRupiah(Number(currentShift.data!.openingCash))}`
              : "Belum ada shift terbuka"}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/shifts">Kelola Shift</Link>
        </Button>
      </div>

      {shiftRequired && !hasShift && (
        <Alert variant="warning">
          <AlertDescription>
            Outlet ini mewajibkan shift. Buka shift terlebih dahulu sebelum
            bertransaksi.{" "}
            <Link href="/dashboard/shifts" className="font-medium underline">
              Buka menu Shift
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {receipt && (
        <Alert variant="success" className="items-center">
          <AlertDescription className="flex-1">
            <span className="font-semibold">Struk {receipt.receiptNo}</span> ·
            Total {formatRupiah(Number(receipt.total))} · Dibayar{" "}
            {formatRupiah(Number(receipt.paidTotal))}
            {Number(receipt.changeTotal) > 0 &&
              ` · Kembalian ${formatRupiah(Number(receipt.changeTotal))}`}
          </AlertDescription>
          <Badge variant="success">Transaksi selesai</Badge>
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
        <Card className="gap-4 py-4">
          <CardContent className="space-y-4 px-4">
            <div className="relative">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Cari nama / SKU / barcode"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="pl-9"
                autoFocus
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {products.data?.items.length === 0 && (
                <p className="col-span-full py-8 text-center text-sm text-muted-foreground">
                  Produk tidak ditemukan.
                </p>
              )}
              {products.data?.items.map((product) => {
                const stock = product.stockBalances.find(
                  (balance) => balance.outletId === outletId,
                );
                const qtyInCart = Number(cart[product.id] ?? "0");
                const outOfStock =
                  product.trackStock && stock
                    ? Number(stock.qtyOnHand) <= 0
                    : false;
                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={outOfStock}
                    onClick={() => setQty(product.id, qtyInCart + 1)}
                    className={cn(
                      "flex flex-col gap-1 rounded-lg border p-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50",
                      qtyInCart > 0 && "border-primary bg-primary/5",
                    )}
                  >
                    <span className="line-clamp-1 text-sm font-medium">
                      {product.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {product.sku}
                    </span>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">
                        {formatRupiah(Number(product.price))}
                      </span>
                      {product.trackStock && stock && (
                        <Badge
                          variant={
                            outOfStock
                              ? "destructive"
                              : Number(stock.qtyOnHand) <=
                                  Number(product.minStock)
                                ? "warning"
                                : "secondary"
                          }
                        >
                          stok {stock.qtyOnHand}
                        </Badge>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="flex flex-col gap-4 py-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)]">
          <CardContent className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ShoppingCart className="size-4" />
              Keranjang ({cartEntries.length})
            </div>

            {cartEntries.length === 0 ? (
              <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                Pilih produk untuk mulai bertransaksi.
              </div>
            ) : (
              <div className="space-y-2">
                {cartEntries.map(([productId, qty]) => {
                  const product = productById.get(productId);
                  if (!product) return null;
                  return (
                    <div
                      key={productId}
                      className="flex items-center gap-2 rounded-lg border p-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {product.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatRupiah(Number(product.price))} × {qty}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="size-7"
                          onClick={() => setQty(productId, Number(qty) - 1)}
                        >
                          <Minus className="size-3.5" />
                        </Button>
                        <span className="w-8 text-center text-sm tabular-nums">
                          {qty}
                        </span>
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="size-7"
                          onClick={() => setQty(productId, Number(qty) + 1)}
                        >
                          <Plus className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-7 text-destructive"
                          onClick={() => setQty(productId, 0)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-3 border-t pt-3">
              <FormField label="Pelanggan" htmlFor="pos-customer">
                <select
                  id="pos-customer"
                  className={selectClassName}
                  value={customerId}
                  onChange={(event) => setCustomerId(event.target.value)}
                >
                  <option value="">Tanpa pelanggan</option>
                  {customers.data?.items.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                    </option>
                  ))}
                </select>
              </FormField>

              {can("sale.discount") && (
                <div className="grid grid-cols-2 gap-2">
                  <FormField label="Tipe diskon" htmlFor="pos-discount-type">
                    <select
                      id="pos-discount-type"
                      className={selectClassName}
                      value={discountType}
                      onChange={(event) =>
                        setDiscountType(
                          event.target.value as "PERCENT" | "AMOUNT",
                        )
                      }
                    >
                      <option value="PERCENT">Persen</option>
                      <option value="AMOUNT">Nominal</option>
                    </select>
                  </FormField>
                  <FormField label="Diskon" htmlFor="pos-discount-value">
                    <Input
                      id="pos-discount-value"
                      type="number"
                      min="0"
                      value={discountValue}
                      onChange={(event) => setDiscountValue(event.target.value)}
                    />
                  </FormField>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-sm font-medium">Pembayaran</p>
                {tenders.map((tender, index) => {
                  const method = paymentMethodById.get(tender.paymentMethodId);
                  return (
                    <div
                      key={index}
                      className="space-y-2 rounded-lg border p-2"
                    >
                      <select
                        aria-label="Metode bayar"
                        className={selectClassName}
                        value={tender.paymentMethodId}
                        onChange={(event) =>
                          setTenders((current) =>
                            current.map((row, rowIndex) =>
                              rowIndex === index
                                ? {
                                    ...row,
                                    paymentMethodId: event.target.value,
                                  }
                                : row,
                            ),
                          )
                        }
                      >
                        <option value="">Pilih metode</option>
                        {methods.data?.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} ({item.type})
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          type="number"
                          min="0"
                          placeholder="Nominal"
                          value={tender.amount}
                          onChange={(event) =>
                            setTenders((current) =>
                              current.map((row, rowIndex) =>
                                rowIndex === index
                                  ? { ...row, amount: event.target.value }
                                  : row,
                              ),
                            )
                          }
                        />
                        <Input
                          type="number"
                          min="0"
                          placeholder="Uang diterima"
                          value={tender.tenderedAmount}
                          disabled={method?.type !== "CASH"}
                          onChange={(event) =>
                            setTenders((current) =>
                              current.map((row, rowIndex) =>
                                rowIndex === index
                                  ? {
                                      ...row,
                                      tenderedAmount: event.target.value,
                                    }
                                  : row,
                              ),
                            )
                          }
                        />
                      </div>
                    </div>
                  );
                })}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setTenders((current) => [...current, { ...emptyTender }])
                    }
                  >
                    Tambah metode
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setTenders((current) =>
                        current.map((row, rowIndex) =>
                          rowIndex === 0
                            ? { ...row, amount: String(roughTotal) }
                            : row,
                        ),
                      )
                    }
                  >
                    Isi total
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>

          <div className="space-y-3 border-t px-4 pt-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Estimasi total</span>
              <span className="text-lg font-semibold">
                {formatRupiah(roughTotal)}
              </span>
            </div>
            <Button
              type="button"
              className="w-full"
              disabled={
                createSale.isPending ||
                cartEntries.length === 0 ||
                (shiftRequired && !hasShift)
              }
              onClick={() => {
                createSale.mutate({
                  merchantId,
                  outletId,
                  customerId: customerId || undefined,
                  items: cartEntries.map(([productId, qty]) => ({
                    productId,
                    qty,
                  })),
                  discount: discountValue
                    ? { type: discountType, value: discountValue }
                    : undefined,
                  tenders: tenders
                    .filter((tender) => tender.paymentMethodId && tender.amount)
                    .map((tender) => ({
                      paymentMethodId: tender.paymentMethodId,
                      amount: tender.amount,
                      tenderedAmount: tender.tenderedAmount || undefined,
                    })),
                  idempotencyKey: crypto.randomUUID(),
                });
              }}
            >
              {createSale.isPending
                ? "Memproses..."
                : `Checkout ${formatRupiah(roughTotal)}`}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

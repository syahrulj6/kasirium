"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  Banknote,
  CreditCard,
  Minus,
  Plus,
  QrCode,
  Search,
  ShoppingCart,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useDebounce } from "use-debounce";

import { FormField, selectClassName } from "~/components/app/form-field";
import { ProductThumb } from "~/components/app/product-thumb";
import { RupiahInput } from "~/components/app/rupiah-input";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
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
import { QrisPaymentDialog } from "~/modules/sales/components/qris-payment-dialog";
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

type ReceiptState = {
  saleId: string;
  receiptNo: string;
  total: string;
  paidTotal: string;
  changeTotal: string;
  status: string;
  items: Array<{
    productName: string;
    qty: string;
    lineTotal: string;
  }>;
};

export default function PosPage() {
  const params = useParams<{ outletId: string }>();
  const outletId = params.outletId;
  const { merchantId, can } = useActiveMerchant();
  const utils = api.useUtils();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [mobileView, setMobileView] = useState<"products" | "cart">("products");
  const [cart, setCart] = useState<Record<string, string>>({});
  const [customerId, setCustomerId] = useState("");
  const [discountType, setDiscountType] = useState<"PERCENT" | "AMOUNT">(
    "PERCENT",
  );
  const [discountValue, setDiscountValue] = useState("");
  const [tenders, setTenders] = useState<TenderRow[]>([{ ...emptyTender }]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptState | null>(null);
  const [midtransQrisEnabled, setMidtransQrisEnabled] = useState(true);
  const [qrSale, setQrSale] = useState<{
    saleId: string;
    receiptNo: string;
    total: string;
    qrUrl: string;
    expiresAt: string;
  } | null>(null);

  const merchant = api.merchant.get.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );
  const outlets = api.merchant.outlets.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );
  const categories = api.catalog.listCategories.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );
  const products = api.catalog.listProducts.useQuery(
    {
      merchantId: merchantId ?? "",
      search: search || undefined,
      categoryId: categoryId || undefined,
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
  const gatewayStatus = api.paymentGateway.status.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );

  const cartItems = useMemo(
    () =>
      Object.entries(cart)
        .filter(([, qty]) => Number(qty) > 0)
        .map(([productId, qty]) => ({ productId, qty })),
    [cart],
  );
  const [debouncedItems] = useDebounce(cartItems, 250);
  const [debouncedDiscount] = useDebounce(discountValue, 250);

  const preview = api.sales.preview.useQuery(
    {
      merchantId: merchantId ?? "",
      outletId,
      items: debouncedItems,
      discount: debouncedDiscount
        ? { type: discountType, value: debouncedDiscount }
        : undefined,
    },
    { enabled: Boolean(merchantId && outletId && debouncedItems.length > 0) },
  );

  const createSale = api.sales.create.useMutation({
    onSuccess: async (sale) => {
      setReceipt({
        saleId: sale.id,
        receiptNo: sale.receiptNo,
        total: sale.total,
        paidTotal: sale.paidTotal,
        changeTotal: sale.changeTotal,
        status: sale.status,
        items: sale.items.map((item) => ({
          productName: item.productName,
          qty: item.qty,
          lineTotal: item.lineTotal,
        })),
      });
      setCart({});
      setDiscountValue("");
      setCustomerId("");
      setTenders([{ ...emptyTender }]);
      setSubmitError(null);
      toast.success(`Transaksi ${sale.receiptNo} berhasil`);
      await utils.sales.list.invalidate();
      await utils.inventory.list.invalidate();
      await utils.catalog.listProducts.invalidate();
    },
    onError: (error) => {
      setSubmitError(error.message);
      toast.error(error.message);
    },
  });

  const createMidtransQris = api.sales.createMidtransQris.useMutation({
    onSuccess: async (data) => {
      setQrSale({
        saleId: data.saleId,
        receiptNo: data.receiptNo,
        total: data.total,
        qrUrl: data.qrUrl,
        expiresAt: new Date(data.expiresAt).toISOString(),
      });
      setCart({});
      setDiscountValue("");
      setCustomerId("");
      setTenders([{ ...emptyTender }]);
      setSubmitError(null);
      await utils.sales.list.invalidate();
      await utils.inventory.list.invalidate();
      await utils.catalog.listProducts.invalidate();
    },
    onError: (error) => {
      setSubmitError(error.message);
      toast.error(error.message);
    },
  });

  const handleQrisPaid = useCallback(
    async (saleId: string) => {
      try {
        const sale = await utils.sales.get.fetch({
          merchantId: merchantId ?? "",
          saleId,
        });
        setReceipt({
          saleId: sale.id,
          receiptNo: sale.receiptNo,
          total: sale.total,
          paidTotal: sale.paidTotal,
          changeTotal: sale.changeTotal,
          status: sale.status,
          items: sale.items.map((item) => ({
            productName: item.productName,
            qty: item.qty,
            lineTotal: item.lineTotal,
          })),
        });
        setQrSale(null);
        toast.success(`Pembayaran ${sale.receiptNo} berhasil`);
        await Promise.all([
          utils.sales.list.invalidate(),
          utils.inventory.list.invalidate(),
          utils.catalog.listProducts.invalidate(),
        ]);
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Gagal memuat struk transaksi",
        );
        setQrSale(null);
      }
    },
    [merchantId, utils],
  );

  const handleQrisClose = useCallback(() => {
    setQrSale(null);
    void utils.inventory.list.invalidate();
    void utils.catalog.listProducts.invalidate();
  }, [utils]);

  const productById = useMemo(
    () =>
      new Map(
        (products.data?.items ?? []).map((product) => [product.id, product]),
      ),
    [products.data],
  );
  const paymentMethodById = useMemo(
    () => new Map((methods.data ?? []).map((method) => [method.id, method])),
    [methods.data],
  );

  const cartEntries = useMemo(
    () => Object.entries(cart).filter(([, qty]) => Number(qty) > 0),
    [cart],
  );
  const roughTotal = cartEntries.reduce((sum, [productId, qty]) => {
    const product = productById.get(productId);
    return sum + (product ? Number(product.price) * Number(qty) : 0);
  }, 0);

  const total = preview.data ? Number(preview.data.total) : roughTotal;

  const activeOutlet = outlets.data?.find((outlet) => outlet.id === outletId);
  const shiftRequired = merchant.data?.requireShift ?? true;
  const hasShift = Boolean(currentShift.data);

  if (!merchantId) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Belum ada merchant. Buka menu Onboarding terlebih dahulu.
      </div>
    );
  }

  if (!can("sale.create")) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Anda tidak memiliki izin membuat penjualan.
      </div>
    );
  }

  const setQty = (productId: string, qty: number) => {
    setSubmitError(null);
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

  const updateTender = (index: number, patch: Partial<TenderRow>) => {
    setSubmitError(null);
    setTenders((current) =>
      current.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    );
  };

  const appliedOtherTenders = (excludeIndex: number) =>
    tenders.reduce((sum, row, index) => {
      if (index === excludeIndex) return sum;
      if (!row.paymentMethodId || !row.amount) return sum;
      return sum + Number(row.amount);
    }, 0);

  const selectMethod = (index: number, methodId: string) => {
    const method = paymentMethodById.get(methodId);
    const remaining = Math.max(0, total - appliedOtherTenders(index));
    setSubmitError(null);
    setTenders((current) =>
      current.map((row, rowIndex) => {
        if (rowIndex !== index) return row;
        if (!method) {
          return {
            ...row,
            paymentMethodId: "",
            amount: "",
            tenderedAmount: "",
          };
        }
        if (method.type === "CASH") {
          return {
            ...row,
            paymentMethodId: methodId,
            amount: remaining > 0 ? String(remaining) : row.amount,
            tenderedAmount: "",
          };
        }
        return {
          ...row,
          paymentMethodId: methodId,
          amount: remaining > 0 ? String(remaining) : "",
          tenderedAmount: "",
        };
      }),
    );
  };

  const applyDiscountInput = (value: string) => {
    setSubmitError(null);
    setDiscountValue(value);
  };

  const activeTenders = tenders.filter(
    (row) => row.paymentMethodId || row.amount || row.tenderedAmount,
  );

  const singleTender =
    activeTenders.length === 1 ? activeTenders[0] : undefined;
  const singleTenderMethod = singleTender
    ? paymentMethodById.get(singleTender.paymentMethodId)
    : undefined;
  const qrisOnlineIntent = Boolean(
    gatewayStatus.data?.configured &&
    midtransQrisEnabled &&
    singleTenderMethod?.code === "QRIS",
  );
  const useMidtransQris = Boolean(
    qrisOnlineIntent &&
    preview.data &&
    singleTender &&
    Number(singleTender.amount) === Number(preview.data.total),
  );

  const validate = (): string | null => {
    if (cartItems.length === 0) return "Keranjang masih kosong.";
    if (shiftRequired && !hasShift) {
      return "Shift belum dibuka. Buka shift terlebih dahulu.";
    }
    if (preview.error) {
      return `Gagal menghitung total: ${preview.error.message}`;
    }
    if (qrisOnlineIntent && (preview.isFetching || !preview.data)) {
      return "Menunggu perhitungan total selesai...";
    }
    if (activeTenders.length === 0)
      return "Pilih minimal satu metode pembayaran.";

    let paidTotal = 0;
    let hasCash = false;
    let hasCredit = false;

    for (const row of activeTenders) {
      const method = paymentMethodById.get(row.paymentMethodId);
      if (!method)
        return "Pilih metode pembayaran pada setiap baris pembayaran.";
      const amount = Number(row.amount);
      if (!row.amount || !Number.isFinite(amount) || amount <= 0) {
        return `Nominal pembayaran ${method.name} wajib diisi dan lebih dari 0.`;
      }
      if (method.type === "CASH") {
        hasCash = true;
        if (row.tenderedAmount) {
          const tendered = Number(row.tenderedAmount);
          if (!Number.isFinite(tendered) || tendered < amount) {
            return `Uang diterima untuk ${method.name} kurang dari nominal.`;
          }
        }
      }
      if (method.type === "CREDIT") {
        hasCredit = true;
      }
      paidTotal += amount;
    }

    if (paidTotal < total) {
      return `Total pembayaran kurang ${formatRupiah(total - paidTotal)}.`;
    }
    if (paidTotal > total && !hasCash) {
      return `Nominal pembayaran melebihi total tagihan ${formatRupiah(paidTotal - total)}.`;
    }
    if (hasCredit && !customerId) {
      return "Pelanggan wajib dipilih untuk pembayaran kredit/hutang.";
    }
    if (discountValue && Number(discountValue) < 0) {
      return "Nilai diskon tidak valid.";
    }
    return null;
  };

  const validationError = validate();

  const handleSearchKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const needle = search.trim().toLowerCase();
    if (!needle) return;
    const list = products.data?.items ?? [];
    const exact = list.find(
      (product) =>
        product.barcode?.toLowerCase() === needle ||
        product.sku.toLowerCase() === needle,
    );
    const target = exact ?? (list.length === 1 ? list[0] : undefined);
    if (!target) {
      if (list.length === 0) toast.error("Produk tidak ditemukan.");
      return;
    }
    setQty(target.id, Number(cart[target.id] ?? "0") + 1);
    setSearch("");
    searchInputRef.current?.focus();
  };

  const handleCheckout = () => {
    setSubmitError(null);
    const error = validate();
    if (error) {
      setSubmitError(error);
      return;
    }
    if (useMidtransQris) {
      createMidtransQris.mutate({
        merchantId,
        outletId,
        customerId: customerId || undefined,
        items: cartItems,
        discount: discountValue
          ? { type: discountType, value: discountValue }
          : undefined,
        idempotencyKey: crypto.randomUUID(),
      });
      return;
    }
    createSale.mutate({
      merchantId,
      outletId,
      customerId: customerId || undefined,
      items: cartItems,
      discount: discountValue
        ? { type: discountType, value: discountValue }
        : undefined,
      tenders: activeTenders.map((tender) => ({
        paymentMethodId: tender.paymentMethodId,
        amount: tender.amount,
        tenderedAmount: tender.tenderedAmount || undefined,
      })),
      idempotencyKey: crypto.randomUUID(),
    });
  };

  const subtotal = preview.data?.subtotal ?? String(roughTotal);
  const discountTotal = preview.data?.discountTotal ?? "0";
  const taxTotal = preview.data?.taxTotal ?? "0";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            {activeOutlet ? activeOutlet.name : "Kasir"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {hasShift
              ? `Shift aktif · modal ${formatRupiah(currentShift.data!.openingCash)}`
              : "Belum ada shift terbuka"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={hasShift ? "success" : "warning"}>
            {hasShift ? "Shift aktif" : "Shift belum dibuka"}
          </Badge>
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/shifts">Kelola Shift</Link>
          </Button>
        </div>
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

      <div className="flex rounded-lg border p-1 lg:hidden">
        <button
          type="button"
          className={cn(
            "flex-1 rounded-md px-3 py-1.5 text-sm font-medium",
            mobileView === "products"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground",
          )}
          onClick={() => setMobileView("products")}
        >
          Produk
        </button>
        <button
          type="button"
          className={cn(
            "flex-1 rounded-md px-3 py-1.5 text-sm font-medium",
            mobileView === "cart"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground",
          )}
          onClick={() => setMobileView("cart")}
        >
          Keranjang ({cartEntries.length})
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_420px]">
        <div
          className={cn(mobileView === "cart" ? "hidden lg:block" : "block")}
        >
          <Card className="gap-4 py-4">
            <CardContent className="space-y-4 px-4">
              <div className="relative">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={searchInputRef}
                  placeholder="Cari nama / SKU / barcode — tekan Enter untuk tambah cepat"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  className="pr-9 pl-9"
                  autoFocus
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Hapus pencarian"
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setSearch("");
                      searchInputRef.current?.focus();
                    }}
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>

              {categories.data && categories.data.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={categoryId === "" ? "default" : "outline"}
                    onClick={() => setCategoryId("")}
                  >
                    Semua
                  </Button>
                  {categories.data
                    .filter((category) => category.isActive)
                    .map((category) => (
                      <Button
                        key={category.id}
                        type="button"
                        size="sm"
                        variant={
                          categoryId === category.id ? "default" : "outline"
                        }
                        className="whitespace-nowrap"
                        onClick={() => setCategoryId(category.id)}
                      >
                        {category.name}
                      </Button>
                    ))}
                </div>
              )}

              {products.isLoading ? (
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <div
                      key={index}
                      className="h-24 animate-pulse rounded-lg bg-muted"
                    />
                  ))}
                </div>
              ) : products.data?.items.length === 0 ? (
                <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                  Produk tidak ditemukan.
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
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
                        data-testid="pos-product-card"
                        disabled={outOfStock}
                        onClick={() => setQty(product.id, qtyInCart + 1)}
                        className={cn(
                          "relative flex flex-col gap-1 rounded-lg border p-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50",
                          qtyInCart > 0 && "border-primary bg-primary/5",
                        )}
                      >
                        {qtyInCart > 0 && (
                          <Badge className="absolute top-2 right-2">
                            {qtyInCart}×
                          </Badge>
                        )}
                        <div className="flex items-start gap-2.5">
                          <ProductThumb
                            src={product.imageUrl}
                            alt={product.name}
                            className="size-12"
                          />
                          <div className="min-w-0 flex-1">
                            <span className="line-clamp-2 pr-8 text-sm leading-tight font-medium">
                              {product.name}
                            </span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              {product.sku}
                            </span>
                          </div>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold">
                            {formatRupiah(product.price)}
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
              )}
            </CardContent>
          </Card>
        </div>

        <div
          className={cn(
            mobileView === "products" ? "hidden lg:flex" : "flex",
            "flex-col",
          )}
        >
          <Card className="flex flex-col gap-4 py-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)]">
            <CardContent className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <ShoppingCart className="size-4" />
                  Keranjang ({cartEntries.length})
                </div>
                {cartEntries.length > 0 && (
                  <button
                    type="button"
                    className="text-xs text-destructive hover:underline"
                    onClick={() => {
                      setCart({});
                      setSubmitError(null);
                    }}
                  >
                    Kosongkan
                  </button>
                )}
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
                    const stock = product.stockBalances.find(
                      (balance) => balance.outletId === outletId,
                    );
                    const overStock =
                      product.trackStock && stock
                        ? Number(qty) > Number(stock.qtyOnHand)
                        : false;
                    return (
                      <div
                        key={productId}
                        className="space-y-1 rounded-lg border p-2"
                      >
                        <div className="flex items-center gap-2">
                          <ProductThumb
                            src={product.imageUrl}
                            alt={product.name}
                            className="size-10"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">
                              {product.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {formatRupiah(product.price)} × {qty} ={" "}
                              {formatRupiah(
                                Number(product.price) * Number(qty),
                              )}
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
                            <Input
                              type="number"
                              min="0.001"
                              step="0.001"
                              value={qty}
                              onChange={(event) =>
                                setQty(productId, Number(event.target.value))
                              }
                              className="h-7 w-16 px-1 text-center text-sm"
                            />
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
                        {overStock && (
                          <p className="text-xs text-destructive">
                            Qty melebihi stok tersedia ({stock?.qtyOnHand}).
                          </p>
                        )}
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
                    onChange={(event) => {
                      setCustomerId(event.target.value);
                      setSubmitError(null);
                    }}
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
                        onChange={(event) => {
                          setDiscountType(
                            event.target.value as "PERCENT" | "AMOUNT",
                          );
                          setSubmitError(null);
                        }}
                      >
                        <option value="PERCENT">Persen</option>
                        <option value="AMOUNT">Nominal</option>
                      </select>
                    </FormField>
                    <FormField label="Diskon" htmlFor="pos-discount-value">
                      {discountType === "AMOUNT" ? (
                        <RupiahInput
                          id="pos-discount-value"
                          value={discountValue}
                          onValueChange={applyDiscountInput}
                        />
                      ) : (
                        <Input
                          id="pos-discount-value"
                          type="number"
                          min="0"
                          value={discountValue}
                          onChange={(event) =>
                            applyDiscountInput(event.target.value)
                          }
                        />
                      )}
                    </FormField>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium">Pembayaran</p>
                    {total > 0 && (
                      <span className="text-xs text-muted-foreground">
                        Sisa:{" "}
                        {formatRupiah(
                          Math.max(
                            0,
                            total -
                              activeTenders.reduce(
                                (sum, row) =>
                                  sum +
                                  (row.paymentMethodId && row.amount
                                    ? Number(row.amount) || 0
                                    : 0),
                                0,
                              ),
                          ),
                        )}
                      </span>
                    )}
                  </div>

                  {tenders.map((tender, index) => {
                    const method = paymentMethodById.get(
                      tender.paymentMethodId,
                    );
                    const amountNumber = Number(tender.amount || 0);
                    const tenderedNumber = Number(
                      tender.tenderedAmount || tender.amount || 0,
                    );
                    const rowChange =
                      method?.type === "CASH" &&
                      Number.isFinite(amountNumber) &&
                      Number.isFinite(tenderedNumber)
                        ? Math.max(0, tenderedNumber - amountNumber)
                        : 0;
                    return (
                      <div
                        key={index}
                        className="space-y-2 rounded-lg border p-2"
                      >
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                          {methods.data?.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              className={cn(
                                "flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-left text-xs transition-colors hover:border-primary/60",
                                tender.paymentMethodId === item.id
                                  ? "border-primary bg-primary/10 font-medium text-primary"
                                  : "text-muted-foreground",
                              )}
                              onClick={() => selectMethod(index, item.id)}
                            >
                              {item.type === "CASH" ? (
                                <Banknote className="size-3.5 shrink-0" />
                              ) : item.code === "QRIS" ? (
                                <QrCode className="size-3.5 shrink-0" />
                              ) : item.type === "CREDIT" ? (
                                <CreditCard className="size-3.5 shrink-0" />
                              ) : (
                                <Wallet className="size-3.5 shrink-0" />
                              )}
                              <span className="truncate">{item.name}</span>
                            </button>
                          ))}
                        </div>

                        {method && (
                          <div className="space-y-2">
                            {method.code === "QRIS" &&
                              gatewayStatus.data?.configured && (
                                <label className="flex items-center gap-2 rounded-md border bg-muted/30 p-2 text-xs">
                                  <input
                                    type="checkbox"
                                    checked={midtransQrisEnabled}
                                    onChange={(event) => {
                                      setSubmitError(null);
                                      setMidtransQrisEnabled(
                                        event.target.checked,
                                      );
                                    }}
                                  />
                                  Gunakan Midtrans QRIS (online) — QR otomatis
                                  dibuat
                                </label>
                              )}
                            <div className="grid grid-cols-2 gap-2">
                              <FormField
                                label={
                                  method.type === "CASH"
                                    ? "Nominal dibayar"
                                    : "Nominal"
                                }
                                htmlFor={`pos-tender-amount-${index}`}
                              >
                                <RupiahInput
                                  id={`pos-tender-amount-${index}`}
                                  placeholder="0"
                                  value={tender.amount}
                                  className={cn(
                                    tender.amount === "" &&
                                      "border-destructive",
                                  )}
                                  onValueChange={(value) =>
                                    updateTender(index, {
                                      amount: value,
                                    })
                                  }
                                />
                              </FormField>
                              {method.type === "CASH" && (
                                <FormField
                                  label="Uang diterima"
                                  htmlFor={`pos-tender-tendered-${index}`}
                                >
                                  <RupiahInput
                                    id={`pos-tender-tendered-${index}`}
                                    placeholder="Uang pas"
                                    value={tender.tenderedAmount}
                                    onValueChange={(value) =>
                                      updateTender(index, {
                                        tenderedAmount: value,
                                      })
                                    }
                                  />
                                </FormField>
                              )}
                            </div>
                            {method.type === "CASH" && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {[
                                  { label: "Uang pas", value: tender.amount },
                                  { label: "50rb", value: "50000" },
                                  { label: "100rb", value: "100000" },
                                ].map((chip) => (
                                  <Button
                                    key={chip.label}
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-xs"
                                    onClick={() =>
                                      updateTender(index, {
                                        tenderedAmount: chip.value,
                                      })
                                    }
                                  >
                                    {chip.label}
                                  </Button>
                                ))}
                                {rowChange > 0 && (
                                  <span className="text-xs text-muted-foreground">
                                    Kembalian {formatRupiah(rowChange)}
                                  </span>
                                )}
                              </div>
                            )}
                            {method.type === "CREDIT" && !customerId && (
                              <p className="text-xs text-warning-foreground">
                                Pilih pelanggan untuk pembayaran kredit/hutang.
                              </p>
                            )}
                            {method.type !== "CASH" && (
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-xs text-muted-foreground">
                                  Sisa tagihan:{" "}
                                  {formatRupiah(
                                    Math.max(
                                      0,
                                      total - appliedOtherTenders(index),
                                    ),
                                  )}
                                </p>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs"
                                  onClick={() =>
                                    updateTender(index, {
                                      amount: String(
                                        Math.max(
                                          0,
                                          total - appliedOtherTenders(index),
                                        ),
                                      ),
                                    })
                                  }
                                >
                                  Isi sisa
                                </Button>
                              </div>
                            )}
                          </div>
                        )}

                        {tenders.length > 1 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs text-destructive"
                            onClick={() => {
                              setSubmitError(null);
                              setTenders((current) =>
                                current.filter(
                                  (_, rowIndex) => rowIndex !== index,
                                ),
                              );
                            }}
                          >
                            Hapus metode
                          </Button>
                        )}
                      </div>
                    );
                  })}

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSubmitError(null);
                      setTenders((current) => [...current, { ...emptyTender }]);
                    }}
                  >
                    <Plus className="size-3.5" />
                    Tambah metode pembayaran
                  </Button>
                </div>
              </div>
            </CardContent>

            <div className="space-y-3 border-t px-4 pt-4">
              <div className="space-y-1 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatRupiah(subtotal)}</span>
                </div>
                {Number(discountTotal) > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Diskon</span>
                    <span className="tabular-nums">
                      -{formatRupiah(discountTotal)}
                    </span>
                  </div>
                )}
                {Number(taxTotal) > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Pajak</span>
                    <span className="tabular-nums">
                      {formatRupiah(taxTotal)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t pt-2 font-semibold">
                  <span>Total</span>
                  <span className="text-lg tabular-nums">
                    {formatRupiah(total)}
                  </span>
                </div>
                {preview.isFetching && (
                  <p className="text-right text-xs text-muted-foreground">
                    Menghitung total...
                  </p>
                )}
              </div>

              {(submitError ?? validationError) && cartEntries.length > 0 && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {submitError ?? validationError}
                  </AlertDescription>
                </Alert>
              )}

              <Button
                type="button"
                className="w-full"
                disabled={
                  createSale.isPending ||
                  createMidtransQris.isPending ||
                  cartEntries.length === 0 ||
                  (shiftRequired && !hasShift)
                }
                onClick={handleCheckout}
              >
                {createMidtransQris.isPending
                  ? "Membuat QR..."
                  : createSale.isPending
                    ? "Memproses..."
                    : useMidtransQris
                      ? `Bayar QRIS ${formatRupiah(total)}`
                      : `Checkout ${formatRupiah(total)}`}
              </Button>
              {!hasShift && shiftRequired && (
                <p className="text-center text-xs text-muted-foreground">
                  Buka shift untuk mengaktifkan checkout.
                </p>
              )}
            </div>
          </Card>
        </div>
      </div>

      <QrisPaymentDialog
        open={Boolean(qrSale)}
        merchantId={merchantId}
        outletId={outletId}
        saleId={qrSale?.saleId ?? null}
        receiptNo={qrSale?.receiptNo ?? ""}
        total={qrSale?.total ?? "0"}
        qrUrl={qrSale?.qrUrl ?? null}
        expiresAt={qrSale?.expiresAt ?? null}
        onPaid={handleQrisPaid}
        onClose={handleQrisClose}
      />

      <Dialog
        open={Boolean(receipt)}
        onOpenChange={(open) => !open && setReceipt(null)}
      >
        <DialogContent>
          {receipt && (
            <>
              <DialogHeader>
                <DialogTitle>Transaksi Berhasil</DialogTitle>
                <DialogDescription>Struk {receipt.receiptNo}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                <div className="rounded-lg border">
                  {receipt.items.map((item, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between border-b p-2 last:border-0"
                    >
                      <span>
                        {item.productName} × {item.qty}
                      </span>
                      <span className="tabular-nums">
                        {formatRupiah(item.lineTotal)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Total</span>
                    <span>{formatRupiah(receipt.total)}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Dibayar</span>
                    <span>{formatRupiah(receipt.paidTotal)}</span>
                  </div>
                  {Number(receipt.changeTotal) > 0 && (
                    <div className="flex justify-between font-medium">
                      <span>Kembalian</span>
                      <span>{formatRupiah(receipt.changeTotal)}</span>
                    </div>
                  )}
                </div>
                <div className="flex justify-end">
                  <Badge variant="success">
                    {receipt.status === "PAID" ? "Lunas" : receipt.status}
                  </Badge>
                </div>
              </div>
              <DialogFooter>
                <Button asChild variant="outline">
                  <Link
                    href={`/receipt/${receipt.saleId}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Cetak Struk
                  </Link>
                </Button>
                <Button type="button" onClick={() => setReceipt(null)}>
                  Transaksi Baru
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

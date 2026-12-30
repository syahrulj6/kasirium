"use client";

import Image from "next/image";
import { useState } from "react";
import { Download, FileUp, Plus, Search } from "lucide-react";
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
import { formatRupiah } from "~/lib/format";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

const emptyForm = {
  name: "",
  sku: "",
  barcode: "",
  price: "",
  costPrice: "",
  categoryId: "",
  taxId: "",
  unit: "pcs",
  minStock: "0",
  trackStock: true,
  initialStock: "",
  initialOutletId: "",
};

export default function ProductsPage() {
  const { merchantId, can } = useActiveMerchant();
  const utils = api.useUtils();
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [open, setOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importErrors, setImportErrors] = useState<
    Array<{ row: number; sku: string; message: string }>
  >([]);
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);

  const categories = api.catalog.listCategories.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );
  const taxes = api.catalog.listTaxes.useQuery(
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
      includeInactive,
      page: 1,
      pageSize: 50,
    },
    { enabled: Boolean(merchantId) },
  );

  const createProduct = api.catalog.createProduct.useMutation({
    onSuccess: async () => {
      toast.success("Produk ditambahkan");
      setForm(emptyForm);
      setOpen(false);
      await utils.catalog.listProducts.invalidate();
      await utils.inventory.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const archiveProduct = api.catalog.archiveProduct.useMutation({
    onSuccess: async () => {
      toast.success("Produk diarsipkan");
      setArchiveId(null);
      await utils.catalog.listProducts.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const updateProduct = api.catalog.updateProduct.useMutation({
    onSuccess: async () => {
      toast.success("Produk diperbarui");
      await utils.catalog.listProducts.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const uploadImage = api.catalog.uploadProductImage.useMutation({
    onSuccess: async () => {
      toast.success("Gambar produk diperbarui");
      await utils.catalog.listProducts.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const importProducts = api.catalog.importProducts.useMutation({
    onSuccess: async (result) => {
      if (result.errors.length > 0) {
        setImportErrors(result.errors);
        toast.error(`${result.errors.length} baris gagal divalidasi`);
        return;
      }
      toast.success(
        `Import selesai: ${result.created} dibuat, ${result.updated} diperbarui`,
      );
      setImportOpen(false);
      setImportText("");
      setImportErrors([]);
      await utils.catalog.listProducts.invalidate();
      await utils.inventory.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const handleExportProducts = async () => {
    if (!merchantId) return;
    try {
      const result = await utils.catalog.exportProducts.fetch({ merchantId });
      const blob = new Blob([result.content], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success("File CSV produk diunduh");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Gagal export produk",
      );
    }
  };

  if (!merchantId) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Belum ada merchant. Buka menu Onboarding terlebih dahulu.
      </div>
    );
  }

  const canWrite = can("catalog.write");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Produk"
        description="Kelola katalog produk, harga, pajak, dan stok awal."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => void handleExportProducts()}
            >
              <Download className="size-4" />
              Export CSV
            </Button>
            {canWrite && (
              <>
                <Button variant="outline" onClick={() => setImportOpen(true)}>
                  <FileUp className="size-4" />
                  Import CSV
                </Button>
                <Button onClick={() => setOpen(true)}>
                  <Plus className="size-4" />
                  Tambah Produk
                </Button>
              </>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Cari nama / SKU / barcode"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(event) => setIncludeInactive(event.target.checked)}
          />
          Tampilkan nonaktif
        </label>
      </div>

      <DataTable
        loading={products.isLoading}
        rows={products.data?.items}
        rowKey={(product) => product.id}
        empty="Belum ada produk."
        columns={[
          {
            key: "product",
            header: "Produk",
            cell: (product) => (
              <div className="flex items-center gap-3">
                {product.imageUrl ? (
                  <Image
                    src={product.imageUrl}
                    alt={product.name}
                    width={36}
                    height={36}
                    unoptimized
                    className="size-9 rounded-md border object-cover"
                  />
                ) : (
                  <div className="flex size-9 items-center justify-center rounded-md border bg-muted text-xs text-muted-foreground">
                    {product.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="font-medium">{product.name}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {product.sku}
                  </p>
                </div>
              </div>
            ),
          },
          {
            key: "category",
            header: "Kategori",
            cell: (product) => product.category?.name ?? "-",
          },
          {
            key: "price",
            header: "Harga",
            className: "text-right",
            cell: (product) => (
              <div className="text-right">
                <p className="font-medium tabular-nums">
                  {formatRupiah(Number(product.price))}
                </p>
                {product.costPrice && (
                  <p className="text-xs text-muted-foreground tabular-nums">
                    HPP {formatRupiah(Number(product.costPrice))}
                  </p>
                )}
              </div>
            ),
          },
          {
            key: "stock",
            header: "Stok",
            cell: (product) =>
              product.stockBalances.length === 0 ? (
                "-"
              ) : (
                <div className="space-y-0.5 text-xs">
                  {product.stockBalances.map((balance) => (
                    <div key={balance.outletId}>
                      <span className="text-muted-foreground">
                        {balance.outletCode}:
                      </span>{" "}
                      {balance.qtyOnHand}
                    </div>
                  ))}
                </div>
              ),
          },
          {
            key: "status",
            header: "Status",
            cell: (product) => (
              <StatusBadge status={product.isActive ? "ACTIVE" : "SUSPENDED"} />
            ),
          },
          {
            key: "actions",
            header: "",
            className: "text-right",
            cell: (product) =>
              canWrite ? (
                <div className="flex flex-wrap justify-end gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={updateProduct.isPending}
                    onClick={() =>
                      updateProduct.mutate({
                        merchantId,
                        productId: product.id,
                        isActive: !product.isActive,
                      })
                    }
                  >
                    {product.isActive ? "Nonaktifkan" : "Aktifkan"}
                  </Button>
                  <label className="inline-flex h-8 cursor-pointer items-center rounded-md border px-3 text-xs font-medium hover:bg-accent">
                    Gambar
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          uploadImage.mutate({
                            merchantId,
                            productId: product.id,
                            base64: String(reader.result ?? ""),
                            mimeType: file.type,
                          });
                        };
                        reader.readAsDataURL(file);
                        event.target.value = "";
                      }}
                    />
                  </label>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => setArchiveId(product.id)}
                  >
                    Arsipkan
                  </Button>
                </div>
              ) : null,
          },
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Tambah Produk</DialogTitle>
            <DialogDescription>
              Harga jual dan HPP dihitung dalam Rupiah.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              createProduct.mutate({
                merchantId,
                name: form.name,
                sku: form.sku,
                barcode: form.barcode || undefined,
                price: form.price,
                costPrice: form.costPrice || "0",
                categoryId: form.categoryId || null,
                taxId: form.taxId || null,
                unit: form.unit || "pcs",
                minStock: form.minStock || "0",
                trackStock: form.trackStock,
                initialStock: form.initialStock || undefined,
                initialOutletId: form.initialOutletId || undefined,
              });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Nama produk" htmlFor="product-name">
                <Input
                  id="product-name"
                  value={form.name}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, name: event.target.value }))
                  }
                  required
                />
              </FormField>
              <FormField label="SKU" htmlFor="product-sku">
                <Input
                  id="product-sku"
                  value={form.sku}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, sku: event.target.value }))
                  }
                  required
                />
              </FormField>
              <FormField label="Barcode (opsional)" htmlFor="product-barcode">
                <Input
                  id="product-barcode"
                  value={form.barcode}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, barcode: event.target.value }))
                  }
                />
              </FormField>
              <FormField label="Satuan" htmlFor="product-unit">
                <Input
                  id="product-unit"
                  value={form.unit}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, unit: event.target.value }))
                  }
                />
              </FormField>
              <FormField label="Harga jual" htmlFor="product-price">
                <Input
                  id="product-price"
                  type="number"
                  min="0"
                  value={form.price}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, price: event.target.value }))
                  }
                  required
                />
              </FormField>
              <FormField label="Harga modal (HPP)" htmlFor="product-cost">
                <Input
                  id="product-cost"
                  type="number"
                  min="0"
                  value={form.costPrice}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, costPrice: event.target.value }))
                  }
                />
              </FormField>
              <FormField label="Kategori" htmlFor="product-category">
                <select
                  id="product-category"
                  className={selectClassName}
                  value={form.categoryId}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, categoryId: event.target.value }))
                  }
                >
                  <option value="">Tanpa kategori</option>
                  {categories.data?.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Pajak" htmlFor="product-tax">
                <select
                  id="product-tax"
                  className={selectClassName}
                  value={form.taxId}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, taxId: event.target.value }))
                  }
                >
                  <option value="">Tanpa pajak</option>
                  {taxes.data?.map((tax) => (
                    <option key={tax.id} value={tax.id}>
                      {tax.name} ({tax.rate}%
                      {tax.isInclusive ? " inklusif" : ""})
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Stok minimum" htmlFor="product-minstock">
                <Input
                  id="product-minstock"
                  type="number"
                  min="0"
                  step="0.001"
                  value={form.minStock}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, minStock: event.target.value }))
                  }
                />
              </FormField>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.trackStock}
                    onChange={(event) =>
                      setForm((f) => ({
                        ...f,
                        trackStock: event.target.checked,
                      }))
                    }
                  />
                  Lacak stok
                </label>
              </div>
              {form.trackStock && (
                <>
                  <FormField
                    label="Stok awal (opsional)"
                    htmlFor="product-initialstock"
                  >
                    <Input
                      id="product-initialstock"
                      type="number"
                      min="0"
                      step="0.001"
                      value={form.initialStock}
                      onChange={(event) =>
                        setForm((f) => ({
                          ...f,
                          initialStock: event.target.value,
                        }))
                      }
                    />
                  </FormField>
                  <FormField label="Outlet stok awal" htmlFor="product-outlet">
                    <select
                      id="product-outlet"
                      className={selectClassName}
                      value={form.initialOutletId}
                      onChange={(event) =>
                        setForm((f) => ({
                          ...f,
                          initialOutletId: event.target.value,
                        }))
                      }
                    >
                      <option value="">Outlet default</option>
                      {outlets.data?.map((outlet) => (
                        <option key={outlet.id} value={outlet.id}>
                          {outlet.name}
                        </option>
                      ))}
                    </select>
                  </FormField>
                </>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createProduct.isPending}>
                {createProduct.isPending ? "Menyimpan..." : "Simpan Produk"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={importOpen}
        onOpenChange={(value) => {
          setImportOpen(value);
          if (!value) {
            setImportText("");
            setImportErrors([]);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Import Produk CSV</DialogTitle>
            <DialogDescription>
              Kolom wajib: sku, name, price. Produk di-upsert berdasarkan SKU;
              kategori baru otomatis dibuat; pajak harus sudah terdaftar.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              importProducts.mutate({ merchantId, csvText: importText });
            }}
          >
            <FormField label="File CSV" htmlFor="product-csv">
              <Input
                id="product-csv"
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  setImportErrors([]);
                  void file.text().then((text) => setImportText(text));
                }}
                required
              />
            </FormField>
            {importText && (
              <p className="text-xs text-muted-foreground">
                {importText.split(/\r?\n/).filter(Boolean).length} baris terbaca
                (termasuk header).
              </p>
            )}
            {importErrors.length > 0 && (
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {importErrors.map((error) => (
                  <p key={`${error.row}-${error.sku}`}>
                    Baris {error.row} ({error.sku || "-"}): {error.message}
                  </p>
                ))}
              </div>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setImportOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={importProducts.isPending || !importText}
              >
                {importProducts.isPending ? "Mengimpor..." : "Import"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiveId)}
        onOpenChange={(value) => !value && setArchiveId(null)}
        title="Arsipkan produk?"
        description="Produk yang diarsipkan tidak tampil di kasir, tetapi riwayat transaksi tetap tersimpan."
        confirmLabel="Arsipkan"
        onConfirm={() => {
          if (archiveId) {
            archiveProduct.mutate({ merchantId, productId: archiveId });
          }
        }}
      />
    </div>
  );
}

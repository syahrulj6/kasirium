"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { DataTable } from "~/components/app/data-table";
import { FormField } from "~/components/app/form-field";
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
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

export default function CategoriesPage() {
  const { merchantId, can } = useActiveMerchant();
  const utils = api.useUtils();
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [taxOpen, setTaxOpen] = useState(false);
  const [name, setName] = useState("");
  const [taxForm, setTaxForm] = useState({
    name: "",
    rate: "11",
    isInclusive: false,
    isDefault: false,
  });

  const categories = api.catalog.listCategories.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );
  const taxes = api.catalog.listTaxes.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );

  const createCategory = api.catalog.createCategory.useMutation({
    onSuccess: async () => {
      toast.success("Kategori ditambahkan");
      setName("");
      setCategoryOpen(false);
      await utils.catalog.listCategories.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const updateCategory = api.catalog.updateCategory.useMutation({
    onSuccess: async () => {
      await utils.catalog.listCategories.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const createTax = api.catalog.createTax.useMutation({
    onSuccess: async () => {
      toast.success("Pajak ditambahkan");
      setTaxForm({
        name: "",
        rate: "11",
        isInclusive: false,
        isDefault: false,
      });
      setTaxOpen(false);
      await utils.catalog.listTaxes.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const updateTax = api.catalog.updateTax.useMutation({
    onSuccess: async () => {
      await utils.catalog.listTaxes.invalidate();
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

  const canWrite = can("category.write");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kategori & Pajak"
        description="Kelola kategori produk dan tarif pajak merchant."
      />

      <Tabs defaultValue="categories">
        <TabsList>
          <TabsTrigger value="categories">
            Kategori ({categories.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="taxes">
            Pajak ({taxes.data?.length ?? 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="categories" className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <Button onClick={() => setCategoryOpen(true)}>
                <Plus className="size-4" />
                Tambah Kategori
              </Button>
            </div>
          )}
          <DataTable
            loading={categories.isLoading}
            rows={categories.data}
            rowKey={(category) => category.id}
            empty="Belum ada kategori."
            columns={[
              {
                key: "name",
                header: "Nama",
                cell: (category) => (
                  <span className="font-medium">{category.name}</span>
                ),
              },
              {
                key: "products",
                header: "Jumlah Produk",
                cell: (category) => category.productCount,
              },
              {
                key: "status",
                header: "Status",
                cell: (category) => (
                  <StatusBadge
                    status={category.isActive ? "ACTIVE" : "SUSPENDED"}
                  />
                ),
              },
              {
                key: "actions",
                header: "",
                className: "text-right",
                cell: (category) =>
                  canWrite ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={updateCategory.isPending}
                      onClick={() =>
                        updateCategory.mutate({
                          merchantId,
                          categoryId: category.id,
                          isActive: !category.isActive,
                        })
                      }
                    >
                      {category.isActive ? "Nonaktifkan" : "Aktifkan"}
                    </Button>
                  ) : null,
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="taxes" className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <Button onClick={() => setTaxOpen(true)}>
                <Plus className="size-4" />
                Tambah Pajak
              </Button>
            </div>
          )}
          <DataTable
            loading={taxes.isLoading}
            rows={taxes.data}
            rowKey={(tax) => tax.id}
            empty="Belum ada pajak."
            columns={[
              {
                key: "name",
                header: "Nama",
                cell: (tax) => <span className="font-medium">{tax.name}</span>,
              },
              {
                key: "rate",
                header: "Tarif",
                cell: (tax) => `${tax.rate}%`,
              },
              {
                key: "inclusive",
                header: "Inklusif",
                cell: (tax) => (tax.isInclusive ? "Ya" : "Tidak"),
              },
              {
                key: "default",
                header: "Default",
                cell: (tax) =>
                  tax.isDefault ? <StatusBadge status="ACTIVE" /> : "Tidak",
              },
              {
                key: "actions",
                header: "",
                className: "text-right",
                cell: (tax) =>
                  canWrite && !tax.isDefault ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={updateTax.isPending}
                      onClick={() =>
                        updateTax.mutate({
                          merchantId,
                          taxId: tax.id,
                          isDefault: true,
                        })
                      }
                    >
                      Jadikan Default
                    </Button>
                  ) : null,
              },
            ]}
          />
        </TabsContent>
      </Tabs>

      <Dialog open={categoryOpen} onOpenChange={setCategoryOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Kategori</DialogTitle>
            <DialogDescription>
              Kategori membantu mengelompokkan produk.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              createCategory.mutate({ merchantId, name });
            }}
          >
            <FormField label="Nama kategori" htmlFor="category-name">
              <Input
                id="category-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </FormField>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCategoryOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createCategory.isPending}>
                Simpan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={taxOpen} onOpenChange={setTaxOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Pajak</DialogTitle>
            <DialogDescription>
              Pajak dapat dipasang per produk atau dipilih sebagai fallback saat
              checkout.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              createTax.mutate({
                merchantId,
                name: taxForm.name,
                rate: taxForm.rate,
                isInclusive: taxForm.isInclusive,
                isDefault: taxForm.isDefault,
              });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Nama pajak" htmlFor="tax-name">
                <Input
                  id="tax-name"
                  value={taxForm.name}
                  onChange={(event) =>
                    setTaxForm((f) => ({ ...f, name: event.target.value }))
                  }
                  required
                />
              </FormField>
              <FormField label="Tarif (%)" htmlFor="tax-rate">
                <Input
                  id="tax-rate"
                  type="number"
                  min="0"
                  step="0.0001"
                  value={taxForm.rate}
                  onChange={(event) =>
                    setTaxForm((f) => ({ ...f, rate: event.target.value }))
                  }
                  required
                />
              </FormField>
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={taxForm.isInclusive}
                  onChange={(event) =>
                    setTaxForm((f) => ({
                      ...f,
                      isInclusive: event.target.checked,
                    }))
                  }
                />
                Harga termasuk pajak (inklusif)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={taxForm.isDefault}
                  onChange={(event) =>
                    setTaxForm((f) => ({
                      ...f,
                      isDefault: event.target.checked,
                    }))
                  }
                />
                Jadikan pajak default
              </label>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setTaxOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createTax.isPending}>
                Simpan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

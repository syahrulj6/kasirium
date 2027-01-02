"use client";

import { useState } from "react";

import { DataTable } from "~/components/app/data-table";
import { FormField, selectClassName } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { Input } from "~/components/ui/input";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

const ACTIVITY_TYPES = [
  "SALE_CREATED",
  "SALE_VOIDED",
  "SALE_REFUNDED",
  "PRODUCT_CREATED",
  "PRODUCT_UPDATED",
  "PRODUCT_STOCK_ADJUSTED",
  "CUSTOMER_CREATED",
  "CUSTOMER_UPDATED",
  "MEMBER_INVITED",
  "MEMBER_JOINED",
  "MEMBER_REMOVED",
  "MEMBER_ROLE_UPDATED",
  "SHIFT_OPENED",
  "SHIFT_CLOSED",
  "DEBT_CREATED",
  "DEBT_PAID",
  "PURCHASE_RECEIVED",
  "SETTINGS_CHANGED",
  "SUBSCRIPTION_CHANGED",
  "INVOICE_CREATED",
  "PAYMENT_RECEIVED",
  "PAYMENT_VERIFIED",
];

export default function ActivityPage() {
  const { merchantId } = useActiveMerchant();
  const [type, setType] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const activity = api.audit.activity.useQuery(
    {
      merchantId: merchantId ?? "",
      type: type || undefined,
      dateFrom: dateFrom
        ? new Date(`${dateFrom}T00:00:00`).toISOString()
        : undefined,
      dateTo: dateTo ? new Date(`${dateTo}T23:59:59`).toISOString() : undefined,
      page: 1,
      pageSize: 50,
    },
    { enabled: Boolean(merchantId) },
  );

  if (!merchantId) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Belum ada merchant. Buka menu Onboarding terlebih dahulu.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Aktivitas"
        description="Log aktivitas bisnis terbaru di merchant Anda."
      />

      <div className="flex flex-wrap items-end gap-3">
        <FormField label="Tipe aktivitas" htmlFor="activity-type">
          <select
            id="activity-type"
            className={`${selectClassName} w-auto`}
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            <option value="">Semua tipe</option>
            {ACTIVITY_TYPES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Dari tanggal" htmlFor="activity-from">
          <Input
            id="activity-from"
            type="date"
            value={dateFrom}
            onChange={(event) => setDateFrom(event.target.value)}
          />
        </FormField>
        <FormField label="Sampai tanggal" htmlFor="activity-to">
          <Input
            id="activity-to"
            type="date"
            value={dateTo}
            onChange={(event) => setDateTo(event.target.value)}
          />
        </FormField>
      </div>

      <DataTable
        loading={activity.isLoading}
        rows={activity.data?.items}
        rowKey={(item) => item.id}
        empty="Belum ada aktivitas."
        columns={[
          {
            key: "time",
            header: "Waktu",
            cell: (item) => (
              <span className="text-xs">
                {new Date(item.createdAt).toLocaleString("id-ID")}
              </span>
            ),
          },
          {
            key: "type",
            header: "Tipe",
            cell: (item) => (
              <span className="font-mono text-xs">{item.type}</span>
            ),
          },
          {
            key: "description",
            header: "Deskripsi",
            cell: (item) => item.description,
          },
          {
            key: "actor",
            header: "Aktor",
            cell: (item) => item.actorName,
          },
          {
            key: "outlet",
            header: "Outlet",
            cell: (item) => item.outletName ?? "-",
          },
        ]}
      />
    </div>
  );
}

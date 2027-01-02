"use client";

import Link from "next/link";
import { useState } from "react";

import { DataTable } from "~/components/app/data-table";
import { FormField, selectClassName } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

type AuditLogDetail = {
  action: string;
  entityType: string;
  entityId: string | null;
  beforeData: unknown;
  afterData: unknown;
  ip: string | null;
  userAgent: string | null;
  actorName: string;
  actorEmail: string | null;
  createdAt: Date;
};

export default function AuditPage() {
  const { merchantId, can } = useActiveMerchant();
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedLog, setSelectedLog] = useState<AuditLogDetail | null>(null);

  const canView = can("merchant.manage");

  const logs = api.audit.logs.useQuery(
    {
      merchantId: merchantId ?? "",
      action: action || undefined,
      entityType: entityType || undefined,
      dateFrom: dateFrom
        ? new Date(`${dateFrom}T00:00:00`).toISOString()
        : undefined,
      dateTo: dateTo ? new Date(`${dateTo}T23:59:59`).toISOString() : undefined,
      page: 1,
      pageSize: 50,
    },
    { enabled: Boolean(merchantId) && canView },
  );

  if (!merchantId) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Belum ada merchant. Buka menu Onboarding terlebih dahulu.
      </div>
    );
  }
  if (!canView) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Audit log hanya dapat diakses oleh Owner.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        description="Jejak teknis perubahan data penting (owner, plan Pro)."
      />

      {logs.error && (
        <Alert variant="info">
          <AlertDescription>
            {logs.error.message}{" "}
            <Link href="/dashboard/billing" className="font-medium underline">
              Lihat plan
            </Link>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <FormField label="Aksi" htmlFor="audit-action">
          <Input
            id="audit-action"
            placeholder="mis. sale.created"
            value={action}
            onChange={(event) => setAction(event.target.value)}
            className="w-44"
          />
        </FormField>
        <FormField label="Entitas" htmlFor="audit-entity">
          <select
            id="audit-entity"
            className={`${selectClassName} w-auto`}
            value={entityType}
            onChange={(event) => setEntityType(event.target.value)}
          >
            <option value="">Semua entitas</option>
            {[
              "Sale",
              "Product",
              "StockMovement",
              "StockTransfer",
              "StockOpname",
              "Purchase",
              "Shift",
              "Member",
              "Invitation",
              "Role",
              "Category",
              "Tax",
              "Supplier",
              "Customer",
              "Merchant",
              "Outlet",
              "BillingPayment",
              "BillingInvoice",
              "Subscription",
            ].map((entity) => (
              <option key={entity} value={entity}>
                {entity}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Dari tanggal" htmlFor="audit-from">
          <Input
            id="audit-from"
            type="date"
            value={dateFrom}
            onChange={(event) => setDateFrom(event.target.value)}
          />
        </FormField>
        <FormField label="Sampai tanggal" htmlFor="audit-to">
          <Input
            id="audit-to"
            type="date"
            value={dateTo}
            onChange={(event) => setDateTo(event.target.value)}
          />
        </FormField>
      </div>

      {!logs.error && (
        <DataTable
          loading={logs.isLoading}
          rows={logs.data?.items}
          rowKey={(log) => log.id}
          empty="Belum ada audit log."
          columns={[
            {
              key: "time",
              header: "Waktu",
              cell: (log) => (
                <span className="text-xs">
                  {new Date(log.createdAt).toLocaleString("id-ID")}
                </span>
              ),
            },
            {
              key: "action",
              header: "Aksi",
              cell: (log) => (
                <span className="font-mono text-xs">{log.action}</span>
              ),
            },
            {
              key: "entity",
              header: "Entitas",
              cell: (log) => (
                <div>
                  <p>{log.entityType}</p>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    {log.entityId ?? "-"}
                  </p>
                </div>
              ),
            },
            {
              key: "actor",
              header: "Aktor",
              cell: (log) => (
                <div>
                  <p>{log.actorName}</p>
                  {log.actorEmail && (
                    <p className="text-xs text-muted-foreground">
                      {log.actorEmail}
                    </p>
                  )}
                </div>
              ),
            },
            {
              key: "actions",
              header: "",
              className: "text-right",
              cell: (log) => (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedLog(log)}
                >
                  Detail
                </Button>
              ),
            },
          ]}
        />
      )}

      <Dialog
        open={Boolean(selectedLog)}
        onOpenChange={(open) => !open && setSelectedLog(null)}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          {selectedLog && (
            <>
              <DialogHeader>
                <DialogTitle>{selectedLog.action}</DialogTitle>
                <DialogDescription>
                  {selectedLog.entityType} ·{" "}
                  {new Date(selectedLog.createdAt).toLocaleString("id-ID")}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="grid gap-1 rounded-lg border p-3">
                  <p>
                    <span className="text-muted-foreground">Aktor: </span>
                    {selectedLog.actorName}
                    {selectedLog.actorEmail
                      ? ` (${selectedLog.actorEmail})`
                      : ""}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Entity ID: </span>
                    <span className="font-mono">
                      {selectedLog.entityId ?? "-"}
                    </span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">IP: </span>
                    {selectedLog.ip ?? "-"}
                  </p>
                  <p className="break-all">
                    <span className="text-muted-foreground">User Agent: </span>
                    {selectedLog.userAgent ?? "-"}
                  </p>
                </div>
                <div>
                  <p className="mb-1 font-medium">Before</p>
                  <pre className="overflow-x-auto rounded-lg border bg-muted/40 p-2">
                    {JSON.stringify(selectedLog.beforeData, null, 2) ?? "null"}
                  </pre>
                </div>
                <div>
                  <p className="mb-1 font-medium">After</p>
                  <pre className="overflow-x-auto rounded-lg border bg-muted/40 p-2">
                    {JSON.stringify(selectedLog.afterData, null, 2) ?? "null"}
                  </pre>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

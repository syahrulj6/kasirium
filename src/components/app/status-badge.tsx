import { Badge } from "~/components/ui/badge";

const STATUS_MAP: Record<
  string,
  {
    label: string;
    variant:
      | "default"
      | "secondary"
      | "outline"
      | "success"
      | "warning"
      | "info"
      | "destructive";
  }
> = {
  PAID: { label: "Lunas", variant: "success" },
  COMPLETED: { label: "Selesai", variant: "success" },
  ACTIVE: { label: "Aktif", variant: "success" },
  OPEN: { label: "Buka", variant: "info" },
  PENDING: { label: "Menunggu", variant: "warning" },
  PARTIAL: { label: "Sebagian", variant: "warning" },
  PARTIALLY_REFUNDED: { label: "Refund Sebagian", variant: "warning" },
  UNPAID: { label: "Belum Bayar", variant: "warning" },
  CLOSED: { label: "Ditutup", variant: "secondary" },
  VOID: { label: "Batal", variant: "destructive" },
  VOIDED: { label: "Dibatalkan", variant: "destructive" },
  REFUNDED: { label: "Refund", variant: "destructive" },
  FAILED: { label: "Gagal", variant: "destructive" },
  REVOKED: { label: "Dicabut", variant: "destructive" },
  SUSPENDED: { label: "Ditangguhkan", variant: "destructive" },
  EXPIRED: { label: "Kedaluwarsa", variant: "secondary" },
  ACCEPTED: { label: "Diterima", variant: "success" },
  INVITED: { label: "Diundang", variant: "warning" },
  SAFE: { label: "Aman", variant: "success" },
  LOW_STOCK: { label: "Stok rendah", variant: "warning" },
};

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const config = STATUS_MAP[status] ?? {
    label: status,
    variant: "outline" as const,
  };
  return (
    <Badge variant={config.variant} className={className}>
      {config.label}
    </Badge>
  );
}

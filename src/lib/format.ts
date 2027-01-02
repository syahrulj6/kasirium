const rupiahFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export type RupiahValue =
  string | number | { toString(): string } | null | undefined;

export function formatRupiah(value: RupiahValue): string {
  if (value === null || value === undefined) return "Rp 0";
  const text =
    typeof value === "number"
      ? String(value)
      : typeof value === "string"
        ? value.trim()
        : value.toString().trim();
  if (!text) return "Rp 0";
  const amount = Number(text);
  if (!Number.isFinite(amount)) return "Rp 0";
  return rupiahFormatter.format(amount).replace(/\u00A0/g, " ");
}

export function formatRupiahInput(value: string | number | null | undefined) {
  const digits = String(value ?? "")
    .replace(/\D/g, "")
    .replace(/^0+(?=\d)/, "");
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export const parseRupiah = (value: string): number => {
  const digits = value.replace(/\D/g, "");
  return digits ? Number(digits) : 0;
};

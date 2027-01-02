import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Boxes,
  ReceiptText,
  ShieldCheck,
  Store,
} from "lucide-react";

import { formatRupiah } from "~/lib/format";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";

const features = [
  {
    title: "Manajemen Produk & Stok",
    description:
      "Kelola produk, kategori, harga, dan stok per outlet dengan ledger yang dapat diaudit.",
    icon: Boxes,
  },
  {
    title: "Transaksi Kasir Cepat",
    description:
      "Checkout cepat dengan split payment, hutang pelanggan, diskon, pajak, dan struk.",
    icon: ReceiptText,
  },
  {
    title: "Laporan & Analitik",
    description:
      "Pantau omzet, laba, metode bayar, produk terlaris, shift, dan piutang secara real-time.",
    icon: BarChart3,
  },
  {
    title: "Multi-Outlet & Staf",
    description:
      "Kelola banyak outlet dan staf dengan role serta permission yang granular.",
    icon: Store,
  },
  {
    title: "Keamanan Akun",
    description:
      "Verifikasi email, session management, dan autentikasi dua faktor TOTP.",
    icon: ShieldCheck,
  },
];

const plans = [
  {
    name: "Starter",
    price: formatRupiah(0),
    period: "/bulan",
    points: ["1 outlet", "2 member", "100 transaksi/bulan", "Laporan dasar"],
    cta: "Mulai Gratis",
    highlighted: false,
  },
  {
    name: "Growth",
    price: formatRupiah(99000),
    period: "/bulan",
    points: [
      "3 outlet",
      "10 member",
      "10.000 transaksi/bulan",
      "Laporan lengkap & export",
    ],
    cta: "Pilih Growth",
    highlighted: true,
  },
  {
    name: "Pro",
    price: formatRupiah(249000),
    period: "/bulan",
    points: [
      "Semua fitur Growth",
      "Outlet & member unlimited",
      "Analitik lanjutan",
      "Prioritas dukungan",
    ],
    cta: "Hubungi Sales",
    highlighted: false,
  },
];

export default function LandingPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-16">
      <header className="flex items-center justify-between">
        <span className="text-xl font-bold text-primary">Kasirium</span>
        <div className="flex items-center gap-2">
          <Button variant="ghost" asChild>
            <Link href="/login">Masuk</Link>
          </Button>
          <Button asChild>
            <Link href="/register">Daftar</Link>
          </Button>
        </div>
      </header>

      <section className="py-20">
        <span className="inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
          POS Modern untuk UMKM hingga usaha menengah
        </span>
        <h1 className="mt-6 max-w-3xl text-4xl leading-tight font-bold tracking-tight md:text-6xl">
          Kelola kasir lebih cepat,{" "}
          <span className="text-primary">rapi, dan profitable.</span>
        </h1>
        <p className="mt-5 max-w-2xl text-base text-muted-foreground">
          Dari katalog produk, stok per outlet, shift kasir, sampai laporan dan
          billing — semuanya dalam satu dashboard yang aman dan teraudit.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button size="lg" asChild>
            <Link href="/register">
              Coba Gratis <ArrowRight />
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/login">Masuk ke Dashboard</Link>
          </Button>
        </div>
      </section>

      <section className="py-12">
        <h2 className="text-3xl font-bold tracking-tight">Fitur</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Semua yang dibutuhkan untuk operasional kasir harian.
        </p>
        <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <Card key={feature.title}>
                <CardHeader>
                  <div className="mb-2 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <CardTitle>{feature.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription>{feature.description}</CardDescription>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="py-16">
        <h2 className="text-3xl font-bold tracking-tight">Harga</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Pilih paket yang sesuai dengan skala usaha Anda.
        </p>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {plans.map((plan) => (
            <Card
              key={plan.name}
              className={
                plan.highlighted ? "border-2 border-primary shadow-lg" : ""
              }
            >
              <CardHeader>
                <CardTitle>{plan.name}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div>
                  <p className="text-2xl font-bold">{plan.price}</p>
                  <p className="text-sm text-muted-foreground">{plan.period}</p>
                </div>
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {plan.points.map((point) => (
                    <li key={point}>• {point}</li>
                  ))}
                </ul>
                <Button
                  asChild
                  className="mt-auto w-full"
                  variant={plan.highlighted ? "default" : "outline"}
                >
                  <Link href="/register">{plan.cta}</Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <footer className="border-t py-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} Kasirium POS
      </footer>
    </main>
  );
}

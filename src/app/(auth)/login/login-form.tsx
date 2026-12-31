"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { type LoginInput, loginSchema } from "~/modules/auth/schemas";
import { authClient } from "~/server/auth/auth-client";

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [serverError, setServerError] = useState<string | null>(null);
  const info =
    searchParams.get("registered") === "1"
      ? "Akun berhasil dibuat. Silakan login setelah verifikasi email."
      : searchParams.get("verified") === "1"
        ? "Email berhasil diverifikasi. Silakan login."
        : null;
  const initialError =
    searchParams.get("error") === "inactive"
      ? "Akun Anda tidak aktif. Hubungi pemilik warung."
      : null;

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    const { data, error } = await authClient.signIn.email({
      email: values.email,
      password: values.password,
    });

    if (error) {
      setServerError(error.message ?? "Email atau password salah");
      return;
    }

    const nextParam = searchParams.get("next");
    const nextPath = nextParam?.startsWith("/") ? nextParam : "/dashboard";

    if ("twoFactorRedirect" in data && data.twoFactorRedirect) {
      router.push(`/verify-mfa?next=${encodeURIComponent(nextPath)}`);
      return;
    }

    router.push(nextPath);
    router.refresh();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Masuk</CardTitle>
        <CardDescription>Masuk ke dashboard Kasirium Anda.</CardDescription>
      </CardHeader>
      <CardContent>
        {info && (
          <div className="mb-4 rounded-md border border-success/40 bg-success p-3 text-sm text-success-foreground">
            {info}
          </div>
        )}
        {(serverError ?? initialError) && (
          <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {serverError ?? initialError}
          </div>
        )}
        <form
          className="space-y-4"
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
        >
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="nama@usaha.id"
              {...form.register("email")}
            />
            {form.formState.errors.email && (
              <p className="text-xs text-destructive">
                {form.formState.errors.email.message}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              <Link
                href="/forgot-password"
                className="text-xs text-muted-foreground hover:underline"
              >
                Lupa password?
              </Link>
            </div>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              {...form.register("password")}
            />
            {form.formState.errors.password && (
              <p className="text-xs text-destructive">
                {form.formState.errors.password.message}
              </p>
            )}
          </div>
          <Button
            type="submit"
            className="w-full"
            disabled={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? "Memproses..." : "Masuk"}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          Belum punya akun?{" "}
          <Link href="/register" className="font-medium text-primary">
            Daftar
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

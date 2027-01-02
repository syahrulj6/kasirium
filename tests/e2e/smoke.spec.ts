import { expect, test } from "@playwright/test";

test("landing page and health endpoint are available", async ({
  page,
  request,
}) => {
  const health = await request.get("/api/health");
  expect(health.ok()).toBeTruthy();
  await expect(health.json()).resolves.toMatchObject({
    status: "ok",
    checks: { database: "ok" },
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("protected dashboard redirects unauthenticated users to login", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await page.waitForURL("**/login**");
  await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();
});

test("seeded admin can log in, see RBAC membership, and log out", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@local.test");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Masuk" }).click();

  await page.waitForURL("**/dashboard");
  await page
    .getByLabel("Pilih merchant")
    .waitFor({ state: "visible", timeout: 15_000 });
  await expect(page.getByLabel("Pilih merchant")).toContainText("Demo Warung");
  await expect(
    page.getByRole("main").getByText("Owner", { exact: true }).first(),
  ).toBeVisible();

  await page.getByRole("button", { name: /Admin Kasirium/ }).click();
  await page.getByRole("menuitem", { name: "Keluar" }).click();
  await page.waitForURL("**/login**");
});

test("sidebar navigation and POS layout work for seeded admin", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@local.test");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Masuk" }).click();
  await page.waitForURL("**/dashboard");

  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Produk", exact: true })
    .first()
    .click();
  await page.waitForURL("**/dashboard/catalog/products");
  await expect(
    page.getByRole("heading", { name: "Produk", exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Import CSV" })).toBeVisible();

  await page.getByRole("button", { name: "Tambah Produk" }).click();
  await page.getByLabel("Harga jual").fill("25000");
  await expect(page.getByLabel("Harga jual")).toHaveValue("25.000");
  await page.getByRole("button", { name: "Batal" }).click();

  await page.goto("/dashboard/outlets");
  await page.getByRole("link", { name: "Buka POS" }).first().click();
  await page.waitForURL("**/pos/**");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Checkout/ })).toBeVisible();

  await page.getByTestId("pos-product-card").first().click();
  await page.getByRole("button", { name: "QRIS", exact: true }).click();
  await expect(page.getByLabel("Nominal").first()).not.toHaveValue("");
  await expect(page.getByText("Sisa tagihan:")).toBeVisible();

  await page.getByRole("button", { name: "Ganti tema" }).click();
  await page.getByRole("menuitem", { name: "Terang" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("billing pages render for seeded owner and platform admin", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@local.test");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Masuk" }).click();
  await page.waitForURL("**/dashboard");

  await page.goto("/dashboard/billing");
  await expect(
    page.getByRole("heading", { name: "Billing & Langganan" }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Pilihan Plan" }),
  ).toBeVisible();

  await page.goto("/dashboard/admin/billing");
  await expect(
    page.getByRole("heading", { name: "Admin Billing", exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole("tab", { name: /Pembayaran/ })).toBeVisible();
});

test("phase 3 dashboard pages render for seeded admin", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@local.test");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Masuk" }).click();
  await page.waitForURL("**/dashboard");

  for (const [path, heading] of [
    ["/dashboard/shifts", "Shift Kasir"],
    ["/dashboard/sales", "Penjualan"],
    ["/dashboard/customers", "Pelanggan"],
    ["/dashboard/debts", "Piutang"],
    ["/dashboard/reports", "Laporan"],
    ["/dashboard/purchases", "Pembelian"],
    ["/dashboard/transfers", "Transfer Stok"],
    ["/dashboard/inventory/opname", "Stok Opname"],
  ] as const) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: heading, exact: true }).first(),
    ).toBeVisible();
  }

  await expect(page.getByRole("button", { name: "Notifikasi" })).toBeVisible();

  await page.context().clearCookies();
});

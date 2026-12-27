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

test("seeded admin can log in and open the dashboard", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@local.test");
  await page.locator('input[name="password"]').fill("password123");
  await page.getByRole("button", { name: "Masuk" }).click();

  await page.waitForURL("**/dashboard/kasir**");
  await expect(page.getByRole("button", { name: "Akun" })).toBeVisible();
});

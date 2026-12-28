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
  await expect(page.getByText("Demo Warung")).toBeVisible();
  await expect(page.getByText("OWNER")).toBeVisible();

  await page.getByRole("button", { name: "Keluar" }).click();
  await page.waitForURL("**/login**");
});

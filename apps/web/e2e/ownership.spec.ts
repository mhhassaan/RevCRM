import { test, expect } from "@playwright/test";
import { ADMIN, SARA_STATE } from "./support/users";

test.use({ storageState: SARA_STATE });

test("a rep cannot open another rep's lead, and has no admin pages", async ({ page, playwright }) => {
  // Find one of Omar's leads through the API as admin (a separate, cookie-isolated client)
  const admin = await playwright.request.newContext({ baseURL: "http://localhost:4100" });
  const login = await admin.post("/api/auth/login", { data: ADMIN });
  expect(login.ok()).toBeTruthy();
  const list = await (await admin.get("/api/leads?pageSize=100")).json();
  const omarLead = list.data.find((l: { owner: { name: string } | null }) => l.owner?.name === "Omar Khalil");
  expect(omarLead).toBeTruthy();
  await admin.dispose();

  await page.goto(`/leads/${omarLead.id}`);
  await expect(page.getByText("This lead does not exist or you do not have access to it.")).toBeVisible();
  await expect(page.getByText(omarLead.name)).toHaveCount(0);

  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Leads" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Users" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Automations" })).toHaveCount(0);

  await page.goto("/users");
  await expect(page.getByText("Only administrators can manage users.")).toBeVisible();
});

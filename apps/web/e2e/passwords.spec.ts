import { expect, test, type Browser, type Page } from "@playwright/test";
import { ADMIN } from "./support/users";

// Fresh sessions: this file signs in as its own users.
test.use({ storageState: { cookies: [], origins: [] } });

const PAT = { name: "Pat Password", email: "pat@crm.local", first: "Start-pass1", second: "Second-pass2", third: "Third-pass3" };

async function signIn(browser: Browser, email: string, password: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  return page;
}

test("a user changes their own password, an admin resets it and the old session ends", async ({ browser }) => {
  const admin = await signIn(browser, ADMIN.email, ADMIN.password);
  const created = await admin.request.post("/api/users", { data: { name: PAT.name, email: PAT.email, password: PAT.first } });
  expect(created.ok()).toBeTruthy();

  // Pat changes the password from the account menu: a wrong current password is shown, a right one works
  const pat = await signIn(browser, PAT.email, PAT.first);
  await pat.getByRole("button", { name: "Account menu" }).click();
  await pat.getByRole("menuitem", { name: "Change password" }).click();
  const dialog = pat.getByRole("dialog", { name: "Change password" });
  await dialog.getByLabel("Current password").fill("not-my-password");
  await dialog.getByLabel("New password", { exact: true }).fill(PAT.second);
  await dialog.getByLabel("Confirm new password").fill(PAT.second);
  await dialog.getByRole("button", { name: "Change password" }).click();
  await expect(dialog.getByText("Current password is wrong")).toBeVisible();

  await dialog.getByLabel("Current password").fill(PAT.first);
  await dialog.getByRole("button", { name: "Change password" }).click();
  await expect(dialog).toBeHidden();
  await expect(pat.getByText("Password changed")).toBeVisible();
  await pat.reload(); // the session carried on with the fresh cookie
  await expect(pat).toHaveURL(/\/dashboard/);

  // The old password is gone, the new one works
  const login = await pat.request.post("/api/auth/login", { data: { email: PAT.email, password: PAT.first } });
  expect(login.status()).toBe(401);

  // Admin resets Pat's password: Pat's open session ends
  await admin.goto("/users");
  await admin.getByPlaceholder("Search name or email").fill("Pat");
  await admin.getByRole("button", { name: `Reset password for ${PAT.name}` }).click();
  const reset = admin.getByRole("dialog", { name: "Reset password" });
  await reset.getByLabel("New password").fill(PAT.third);
  await reset.getByRole("button", { name: "Reset password" }).click();
  await expect(admin.getByText(`Password reset for ${PAT.name}`)).toBeVisible();

  await pat.reload();
  await expect(pat).toHaveURL(/\/login$/);
  await signIn(browser, PAT.email, PAT.third);
});

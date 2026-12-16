import { test as setup, expect } from "@playwright/test";
import { SARA, SARA_STATE } from "./support/users";

// Sign in through the real login form once and keep the session for the rep journeys.
setup("sign in as Sara", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(SARA.email);
  await page.getByLabel("Password").fill(SARA.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.context().storageState({ path: SARA_STATE });
});

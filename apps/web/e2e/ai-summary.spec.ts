import { test, expect } from "@playwright/test";
import { SARA_STATE } from "./support/users";

test.use({ storageState: SARA_STATE });

test("AI summary shows the fake provider's answer (browser -> API -> provider)", async ({ page }) => {
  await page.goto("/leads");
  await page.getByRole("option").first().click();
  await page.getByRole("button", { name: "Generate summary" }).click();

  const summary = page.getByRole("region", { name: "Summary" });
  await expect(summary.getByText("Fake summary: the lead asked about pricing and wants a demo next week.")).toBeVisible();
  await expect(summary.getByText("Send the pricing sheet")).toBeVisible();
  await expect(summary.getByText("Book the demo call")).toBeVisible();
});

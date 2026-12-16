import { test, expect } from "@playwright/test";
import { SARA_STATE } from "./support/users";

test.use({ storageState: SARA_STATE });

// One sequential journey: every step needs the record made by the one before.
test.describe.serial("rep journey: lead -> qualified -> deal -> won", () => {
  const stamp = Date.now();
  const leadName = `Browser Lead ${stamp}`;
  const dealTitle = `Browser Deal ${stamp}`;

  test("create a lead: it is listed and has the First contact task", async ({ page }) => {
    await page.goto("/leads");
    await page.getByRole("button", { name: "New lead" }).click();
    const dialog = page.getByRole("dialog", { name: "New lead" });
    await dialog.getByLabel("Name", { exact: true }).fill(leadName);
    await dialog.getByLabel("Email").fill(`browser-${stamp}@example.com`);
    await dialog.getByRole("button", { name: "Create lead" }).click();

    await expect(page.getByRole("heading", { name: leadName, level: 1 })).toBeVisible();
    await expect(page.getByRole("option", { name: new RegExp(leadName) })).toBeVisible();
    await expect(page.getByRole("region", { name: "Lead score" })).toBeVisible();

    await page.getByRole("tab", { name: /Tasks/ }).click();
    await expect(page.getByRole("checkbox", { name: `Complete: First contact: ${leadName}` })).toBeVisible();
  });

  test("set Qualified: the follow-up task appears; a call can be logged", async ({ page }) => {
    await page.goto("/leads");
    await page.getByRole("option", { name: new RegExp(leadName) }).click();
    await page.getByRole("button", { name: /Status: New/ }).click();
    await page.getByRole("menuitemradio", { name: "Qualified" }).click();
    await expect(page.getByRole("button", { name: /Status: Qualified/ })).toBeVisible();

    await page.getByRole("tab", { name: /Tasks/ }).click();
    await expect(page.getByRole("checkbox", { name: `Complete: Follow up with qualified lead: ${leadName}` })).toBeVisible();

    await page.getByRole("tab", { name: /Activity/ }).click();
    await page.getByRole("textbox", { name: "Activity text" }).fill("Called about pricing");
    await page.getByRole("button", { name: "Call", exact: true }).click();
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Called about pricing")).toBeVisible();
    // the status change shows as a quiet system row between the notes
    await expect(page.getByText("Sara changed status from New to Qualified")).toBeVisible();
  });

  test("create a deal and move it to Proposal, then Won", async ({ page }) => {
    await page.goto("/leads");
    await page.getByRole("option", { name: new RegExp(leadName) }).click();
    await page.getByRole("tab", { name: /Deals/ }).click();
    await page.getByRole("button", { name: "New deal" }).click();
    const dialog = page.getByRole("dialog", { name: "New deal" });
    await dialog.getByLabel("Title").fill(dealTitle);
    await dialog.getByLabel("Value (USD)").fill("5000");
    await dialog.getByRole("button", { name: "Create deal" }).click();
    await page.getByRole("link", { name: dealTitle }).click();

    const detail = page.getByRole("complementary", { name: "Deal detail" });
    await expect(detail.getByRole("heading", { name: dealTitle })).toBeVisible();

    await detail.getByRole("button", { name: /Stage: New opportunity/ }).click();
    await page.getByRole("menuitemradio", { name: "Proposal" }).click();
    await expect(detail.getByRole("button", { name: /Stage: Proposal/ })).toBeVisible();
    await expect(detail.getByRole("checkbox", { name: `Complete: Follow up on proposal: ${dealTitle}` })).toBeVisible();

    // Won asks for confirmation first
    await detail.getByRole("button", { name: /Stage: Proposal/ }).click();
    await page.getByRole("menuitemradio", { name: "Won" }).click();
    const confirm = page.getByRole("dialog", { name: "Mark deal as won?" });
    await confirm.getByLabel("Note (optional)").fill("Signed in the browser test");
    await confirm.getByRole("button", { name: "Mark as won" }).click();

    await expect(detail.getByRole("button", { name: /Stage: Won/ })).toBeVisible();
    await expect(detail.getByRole("checkbox", { name: `Complete: Kick-off: ${dealTitle}` })).toBeVisible();
  });

  test("the lead is now Converted", async ({ page }) => {
    await page.goto("/leads");
    await page.getByRole("option", { name: new RegExp(leadName) }).click();
    await expect(page.getByRole("button", { name: /Status: Converted/ })).toBeVisible();
    await expect(page.getByText("Sara changed status from Qualified to Converted")).toBeVisible();
  });
});

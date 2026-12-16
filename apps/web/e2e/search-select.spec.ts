import { test, expect } from "@playwright/test";
import { SARA_STATE } from "./support/users";

test.use({ storageState: SARA_STATE });

// The record pickers search the API as you type (not "the first 100 records"), and work from the keyboard.
test.describe.serial("record pickers", () => {
  const stamp = Date.now();
  const leadName = `Picker Lead ${stamp}`;
  const dealTitle = `Picker Deal ${stamp}`;
  const taskTitle = `Picker Task ${stamp}`;

  test("create a lead to pick later", async ({ page }) => {
    await page.goto("/leads?new=1");
    const dialog = page.getByRole("dialog", { name: "New lead" });
    await dialog.getByLabel("Name", { exact: true }).fill(leadName);
    await dialog.getByRole("button", { name: "Create lead" }).click();
    await expect(page.getByRole("heading", { name: leadName, level: 1 })).toBeVisible();
  });

  test("new deal: choose the lead through the combobox with the keyboard", async ({ page }) => {
    await page.goto("/deals?new=1");
    const dialog = page.getByRole("dialog", { name: "New deal" });
    await dialog.getByLabel("Title").fill(dealTitle);
    await dialog.getByLabel("Value (USD)").fill("1200");

    const lead = dialog.getByRole("combobox", { name: "Linked lead" });
    await lead.click();
    await lead.fill(`Picker Lead ${stamp}`);
    await expect(page.getByRole("listbox", { name: "Linked lead" }).getByRole("option")).toHaveCount(1);
    await expect(lead).toHaveAttribute("aria-expanded", "true");
    await lead.press("ArrowDown"); // single result: wraps onto itself
    await lead.press("Enter");
    await expect(lead).toHaveValue(leadName);
    await expect(lead).toHaveAttribute("aria-expanded", "false");

    // A term that matches nothing says so
    const company = dialog.getByRole("combobox", { name: "Company" });
    await company.fill("zzz-no-such-company");
    await expect(page.getByText("No companies match")).toBeVisible();
    await company.press("Escape"); // closes the list only, the dialog stays
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "Create deal" }).click();
    await expect(dialog).toBeHidden();

    await page.goto("/leads");
    await page.getByRole("option", { name: new RegExp(leadName) }).click();
    await page.getByRole("tab", { name: /Deals/ }).click();
    await expect(page.getByRole("link", { name: dealTitle })).toBeVisible();
  });

  test("new task: pick a lead by typing, with Escape, arrows and Enter", async ({ page }) => {
    await page.goto("/tasks?new=1");
    const dialog = page.getByRole("dialog", { name: "New task" });
    await dialog.getByLabel("Title *").fill(taskTitle);

    const lead = dialog.getByRole("combobox", { name: "Lead *" });
    await lead.fill("Picker Lead");
    await expect(page.getByRole("option", { name: new RegExp(leadName) })).toBeVisible();
    await lead.press("Escape");
    await expect(lead).toHaveAttribute("aria-expanded", "false");
    await expect(dialog).toBeVisible();

    await lead.press("ArrowDown"); // reopens
    await expect(lead).toHaveAttribute("aria-expanded", "true");
    await lead.fill(`Picker Lead ${stamp}`);
    await expect(page.getByRole("listbox").getByRole("option")).toHaveCount(1);
    await lead.press("Enter");
    await expect(lead).toHaveValue(leadName);

    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(taskTitle)).toBeVisible();
  });
});

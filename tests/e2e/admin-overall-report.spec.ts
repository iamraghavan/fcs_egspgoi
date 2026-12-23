import { test, expect, resetData, loginFast, USERS } from "./fixtures";

test.beforeEach(resetData);

test("admin can switch between a year report and the overall report", async ({ page }) => {
  await loginFast(page, "admin");
  await page.goto(`/u/portal/dashboard/admin/reports?uid=${USERS.admin.id}`);

  await expect(page.getByText("Overall report · All academic years")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Academic year breakdown" })).toBeVisible();

  await page.getByText("Academic Cycle").locator("..").getByRole("combobox").click();
  await page.getByRole("option", { name: "Academic Year 2025-2026" }).click();
  await expect(page.getByText("Academic year report · 2025-2026")).toBeVisible();

  await page.getByRole("button", { name: "Overall Report" }).click();
  await expect(page.getByText("Overall report · All academic years")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Academic year breakdown" })).toBeVisible();
});

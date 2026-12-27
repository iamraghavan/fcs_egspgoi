import { test, expect, resetData, loginFast, USERS, API } from "./fixtures";

test.beforeEach(resetData);

test("admin can switch between a year report and the overall report", async ({ page }) => {
  await loginFast(page, "admin");
  await page.route("**/api/v1/analytics/academic-years", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        byYear: { "2024-2025": { totalCredits: 1 }, "2025-2026": { totalCredits: 1 } },
      }),
    }),
  );
  await page.goto(`/u/portal/dashboard/admin/reports?uid=${USERS.admin.id}`);

  await expect(page.getByText("Overall report · All academic years")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Academic year breakdown" })).toBeVisible();

  await page.getByRole("combobox", { name: "Academic years" }).click();
  await expect(page.getByRole("option", { name: "Academic Year 2024-25" })).toBeVisible();
  await page.getByRole("option", { name: "Academic Year 2025-26" }).click();
  await expect(page.getByText("Academic year report · 2025-26")).toBeVisible();
  await page.getByRole("option", { name: "Academic Year 2024-25" }).click();
  await expect(page.getByText("Academic year report · 2025-26, 2024-25")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Overall Report" }).click();
  await expect(page.getByText("Overall report · All academic years")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Academic year breakdown" })).toBeVisible();
});

test("college, department, credit type and status filters combine in the preview", async ({ page }) => {
  await loginFast(page, "admin");
  await page.goto(`/u/portal/dashboard/admin/reports?uid=${USERS.admin.id}`);
  await expect(page.getByRole("heading", { name: "College breakdown" })).toBeVisible();

  await page.getByRole("combobox", { name: "College" }).click();
  await page.getByRole("option", { name: "EGSPEC" }).click();
  await page.getByRole("combobox", { name: "Department" }).click();
  await page.getByRole("option", { name: "CSE" }).click();
  await page.getByText("Credit Type").locator("..").getByRole("combobox").click();
  await page.getByRole("option", { name: "Positive (+)" }).click();
  await page.getByText("Status", { exact: true }).locator("..").getByRole("combobox").click();
  await page.getByRole("option", { name: "Approved" }).click();

  await expect(page.getByText(/positive credit 001/i)).toBeVisible();
  await expect(page.getByText("EGSPEC / CSE")).toBeVisible();
  await page.getByRole("button", { name: "Overall Report" }).click();
  await expect(page.getByText("All institutions").first()).toBeVisible();
});

test("faculty ranking and repeated PDF and Excel exports work", async ({ page }) => {
  await loginFast(page, "admin");
  await page.goto(`/u/portal/dashboard/admin/reports?uid=${USERS.admin.id}`);
  await page.getByPlaceholder("Search name or ID...").fill("faculty1");
  await page.getByRole("button", { name: /faculty faculty1/i }).click();
  await page.getByText("View Mode").locator("..").getByRole("combobox").click();
  await page.getByRole("option", { name: "Faculty Ranking" }).click();
  await expect(page.getByText("Faculty Rankings")).toBeVisible();

  for (const [format, extension] of [
    ["PDF", ".pdf"],
    ["Excel", ".xlsx"],
  ] as const) {
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("radio", { name: format, exact: true }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download" }).click();
    const filename = (await download).suggestedFilename();
    expect(filename).toMatch(/^FCS_Ranking_/);
    expect(filename.endsWith(extension)).toBe(true);
  }
});

test("ranking filters and export options reach the export request", async ({ page }) => {
  await loginFast(page, "admin");
  await page.goto(`/u/portal/dashboard/admin/reports?uid=${USERS.admin.id}`);
  await page.getByText("View Mode").locator("..").getByRole("combobox").click();
  await page.getByRole("option", { name: "Faculty Ranking" }).click();
  await expect(page.getByText("Faculty Rankings")).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Rank" })).toBeVisible();

  await page.getByRole("combobox", { name: "Show top ranks" }).click();
  await page.getByRole("option", { name: "Top 10", exact: true }).click();
  await page.getByRole("switch", { name: /Include faculty with no credits/ }).click();

  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("checkbox", { name: /Appeal history/ }).click();
  const request = page.waitForRequest((entry) => entry.url().includes("/reports/download?"));
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download" }).click();
  const query = new URL((await request).url()).searchParams;
  expect(query.get("view")).toBe("ranking");
  expect(query.get("top")).toBe("10");
  expect(query.get("includeZero")).toBe("true");
  expect(query.get("sections")?.split(",")).not.toContain("appeals");
  expect((await download).suggestedFilename()).toMatch(/^FCS_Ranking_.*\.xlsx$/);
});

test("accepted appeal appears in the detailed all-year preview and combined Excel download", async ({ page }) => {
  const session = await loginFast(page, "admin");
  const decision = await page.request.put(`${API}/api/v1/admin/credits/negative/7c0000000000000000000005/appeal`, {
    headers: { Authorization: `Bearer ${session.token}` },
    data: { status: "accepted", notes: "Verified leave for the report" },
  });
  expect(decision.status()).toBe(200);
  await page.goto(`/u/portal/dashboard/admin/reports?uid=${USERS.admin.id}`);

  await expect(page.getByRole("heading", { name: /negative credits.*highest to lowest/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Appeal and decision history" })).toBeVisible();
  await expect(page.getByText("Verified leave for the report").first()).toBeVisible();
  await page.getByRole("combobox", { name: "Appeal status" }).click();
  await page.getByRole("option", { name: "Accepted appeals" }).click();
  await expect(page.getByText("Verified leave for the report").first()).toBeVisible();

  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("radio", { name: /^All academic years \(keeps/ }).click();
  const request = page.waitForRequest((entry) => entry.url().includes("/reports/download?"));
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download" }).click();
  const query = new URL((await request).url()).searchParams;
  expect(query.get("academicYear")).toBeNull();
  expect(query.get("appealStatus")).toBe("accepted");
  expect((await download).suggestedFilename()).toMatch(/^FCS_Report_overall_All_Years_.*\.xlsx$/);
});

test("faculty ledger Excel download uses the selected academic cycle and faculty search", async ({ page }) => {
  await loginFast(page, "admin");
  await page.goto(`/u/portal/dashboard/admin/faculty-ledger?uid=${USERS.admin.id}`);
  await expect(page.getByRole("heading", { name: "Faculty Ledger" })).toBeVisible();
  await page.getByRole("combobox", { name: "Academic cycle" }).click();
  await expect(page.getByRole("option", { name: "All academic years" })).toBeVisible();
  await page.getByRole("option", { name: "2025-2026" }).click();
  await page.getByRole("combobox", { name: "Credit type" }).click();
  await page.getByRole("option", { name: "Positive credits" }).click();
  await page.getByRole("textbox", { name: "Search faculty ranking" }).fill("faculty1");

  const request = page.waitForRequest((entry) => entry.url().includes("/faculty-ledger/ranking/export?"));
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Excel" }).click();
  const query = new URL((await request).url()).searchParams;
  expect(query.get("academicYear")).toBe("2025-2026");
  expect(query.get("type")).toBe("positive");
  expect(query.get("search")).toBe("faculty1");
  expect((await download).suggestedFilename()).toMatch(/EGSPGOI_Faculty_Ranking_.*\.xlsx$/);
});

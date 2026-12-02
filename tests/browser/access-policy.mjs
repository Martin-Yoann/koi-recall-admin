import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.ADMIN_BROWSER_BASE_URL || "http://127.0.0.1:3024";
if (!["127.0.0.1", "localhost"].includes(new URL(base).hostname))
  throw new Error("Browser regressions require a local test server.");
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    await context.addInitScript(() =>
      localStorage.setItem(
        "koi_admin_session",
        JSON.stringify({
          token: "isolated-browser-token",
          staffUserId: "test-user",
          email: "browser@example.invalid",
          name: "Browser test",
          role: "ADMIN",
          expiresAt: "2099-01-01T00:00:00.000Z",
        }),
      ),
    );
    let enabled = false,
      holdNext = false,
      pending = [],
      accessCalls = 0,
      writes = 0,
      blocked = false,
      accessFails = false,
      approvalTypes = ["replacement"],
      historical = false,
      caseApproved = false,
      noReturn = false,
      caseCsvExports = 0,
      configMissing = false;
    const permissions = [
      "case.export",
      "case.queue.read",
      "case.detail.read",
      "case.status.transition",
      "staff.read",
      "audit.read",
    ];
    const snapshot = () => ({
      revision: 1,
      isOwner: false,
      permissions,
      roles: { ADMIN: { name: "Admin", permissions } },
      permissionNames: {},
      ...(configMissing
        ? {}
        : { operationalConfig: { refundExportCreationEnabled: enabled } }),
    });
    await context.route(
      "https://koi-recall-backend.vercel.app/**",
      async (route) => {
        const req = route.request(),
          path = new URL(req.url()).pathname;
        const send = (data) =>
          route.fulfill({
            status: 200,
            contentType: "application/json",
            headers: {
              "Access-Control-Allow-Origin": "*",
              "Access-Control-Allow-Headers": "*",
            },
            body: JSON.stringify(data),
          });
        if (req.method() === "OPTIONS")
          return route.fulfill({
            status: 204,
            headers: {
              "Access-Control-Allow-Origin": "*",
              "Access-Control-Allow-Headers": "*",
              "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE",
            },
          });
        if (path === "/admin/sessions/refresh")
          return send({
            token: "isolated-browser-token",
            staffUserId: "test-user",
            role: "ADMIN",
            displayName: "Browser test",
            expiresAt: "2099-01-01T00:00:00.000Z",
          });
        if (req.method() !== "GET") {
          writes++;
          return route.fulfill({
            status: 500,
            body: "Business writes are forbidden in this browser test",
          });
        }
        if (path === "/admin/access") {
          accessCalls++;
          if (accessFails)
            return route.fulfill({
              status: 503,
              contentType: "application/problem+json",
              headers: { "Access-Control-Allow-Origin": "*" },
              body: JSON.stringify({
                status: 503,
                title: "Unavailable",
                detail: "Isolated failure test",
              }),
            });
          const data = snapshot();
          if (holdNext) {
            holdNext = false;
            pending.push(() => send(data));
            return;
          }
          return send(data);
        }
        if (path === "/admin/cases/export") {
          caseCsvExports++;
          return route.fulfill({
            status: 200,
            headers: {
              "Access-Control-Allow-Origin": "*",
              "Content-Disposition": 'attachment; filename="cases.csv"',
            },
            contentType: "text/csv",
            body: "caseReference,status\nKOI-TEST-12345678,approved\n",
          });
        }
        if (path === "/admin/refund-exports")
          return send({
            batches: [
              {
                batchId: "historical-test-batch",
                purpose: "Historical reconciliation",
                rowCount: 1,
                createdBy: "Test",
                createdAt: "2026-11-30T00:00:00Z",
                fileSha256: "test-hash",
              },
            ],
          });
        if (path === "/admin/cases/KOI-TEST-12345678")
          return send({
            case: {
              caseReference: "KOI-TEST-12345678",
              status: "approved",
              subtype: "standard",
              incidentFlag: false,
              submittedAt: "2026-11-30T00:00:00Z",
              assignedToStaffUserId: null,
              assignedAt: null,
              products: [],
              documents: [],
              events: [],
              consumer: {
                piiTier: "masked",
                firstName: "Test",
                lastName: "Consumer",
              },
              resolution: {
                id: "test-resolution",
                caseId: "test-case",
                status: historical
                  ? "externally_completed"
                  : caseApproved
                    ? "approved"
                    : "requested",
                requestedType: historical ? "refund" : "replacement",
                approvedType: historical
                  ? "refund"
                  : caseApproved
                    ? "replacement"
                    : null,
                workflowVersion: noReturn ? "no_return_v1" : null,
                refundAmountMinor: historical ? 1234 : null,
                currency: historical ? "USD" : null,
                version: 1,
              },
              resolutionPolicy: blocked
                ? undefined
                : {
                    campaignVersionId: "pinned",
                    status: "ready",
                    allowedApprovalTypes: approvalTypes,
                    blockingReason: null,
                    reviewReason: null,
                  },
              workflow: {
                currentStage: "resolution_approval",
                responsibleDepartment: "customer_service",
                nextAction: "Approve a Replacement resolution.",
                allowedActions: historical
                  ? []
                  : caseApproved
                    ? ["resolution:cancel"]
                    : ["resolution:approve", "resolution:cancel"],
                blockingReasons: [],
                publicStatus: "in_review",
              },
            },
          });
        if (path.endsWith("/escalations")) return send({ escalations: [] });
        if (path === "/admin/staff") return send({ staff: [] });
        if (path === "/admin/audit" || path === "/admin/audit-events")
          return send({ events: [], total: 0 });
        return send({ cases: [], total: 0, items: [] });
      },
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/exports");
    await page.getByText("historical-test-batch", { exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "New Export", exact: true })
        .count(),
      0,
    );
    assert.equal(await page.locator('nav a[href="/exports"]').count(), 0);
    enabled = true;
    let wait = page.waitForResponse((r) => r.url().endsWith("/admin/access"));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await wait;
    await page
      .getByRole("button", { name: "New Export", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "New Export", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    enabled = false;
    wait = page.waitForResponse((r) => r.url().endsWith("/admin/access"));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await wait;
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(
      await page
        .getByRole("button", { name: "New Export", exact: true })
        .count(),
      0,
    );
    // A slow older response must not reopen the button after the latest response disabled it.
    enabled = true;
    holdNext = true;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(150);
    assert.equal(pending.length, 1);
    enabled = false;
    wait = page.waitForResponse((r) => r.url().endsWith("/admin/access"));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await wait;
    await pending.shift()();
    await page.waitForTimeout(150);
    assert.equal(
      await page
        .getByRole("button", { name: "New Export", exact: true })
        .count(),
      0,
    );
    enabled = true;
    holdNext = true;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(150);
    assert.equal(pending.length, 1);
    enabled = false;
    wait = page.waitForResponse((r) => r.url().endsWith("/admin/access"));
    await page.evaluate(() => {
      const value = JSON.stringify({
        token: "different-test-session",
        staffUserId: "different-test-user",
        email: "other@example.invalid",
        name: "Other test",
        role: "ADMIN",
        expiresAt: "2099-01-01T00:00:00Z",
      });
      localStorage.setItem("koi_admin_session", value);
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "koi_admin_session",
          newValue: value,
        }),
      );
    });
    await wait;
    await pending.shift()();
    await page.waitForTimeout(150);
    assert.equal(
      await page
        .getByRole("button", { name: "New Export", exact: true })
        .count(),
      0,
    );
    enabled = true;
    wait = page.waitForResponse((r) => r.url().endsWith("/admin/access"));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await wait;
    await page
      .getByRole("button", { name: "New Export", exact: true })
      .waitFor();
    accessFails = true;
    wait = page.waitForResponse((r) => r.url().endsWith("/admin/access"));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await wait;
    await page
      .getByRole("button", { name: "New Export", exact: true })
      .waitFor({ state: "hidden" });
    accessFails = false;
    await page.goto(base + "/cases/KOI-TEST-12345678");
    await page.getByText("Approval details", { exact: false }).waitFor();
    assert.equal(await page.locator("#resolution-type").count(), 0);
    assert.equal(await page.locator("#refund-currency").count(), 0);
    assert.equal(
      await page.getByRole("button", { name: "approve", exact: true }).count(),
      1,
    );
    blocked = true;
    await page.reload();
    await page.getByRole("button", { name: "cancel", exact: true }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "approve", exact: true }).count(),
      0,
    );
    await page
      .locator("#resolution-note")
      .fill("Unsaved approval note retained for this same user");
    wait = page.waitForResponse((r) => r.url().endsWith("/admin/access"));
    await page.evaluate(() => {
      const user = JSON.parse(localStorage.getItem("koi_admin_session"));
      user.token = "rotated-token-same-user";
      localStorage.setItem("koi_admin_session", JSON.stringify(user));
      window.dispatchEvent(new Event("koi_admin_session_refreshed"));
    });
    await wait;
    await page.locator("#resolution-note").waitFor();
    const noteAfterRotation = await page
      .locator("#resolution-note")
      .inputValue();
    assert.equal(
      noteAfterRotation,
      "Unsaved approval note retained for this same user",
      "Same-account renewal must preserve unsaved case input",
    );
    // AC-10: a stale refund override and amount must not survive a policy refresh.
    blocked = false;
    approvalTypes = ["replacement", "refund"];
    await page.reload();
    await page.locator("#resolution-type").click();
    await page
      .locator(".ant-select-item-option-content")
      .getByText("Refund", { exact: true })
      .click();
    await page.locator("#refund-amount").fill("19.95");
    await page.locator("#refund-currency").fill("EUR");
    approvalTypes = ["replacement"];
    await page
      .getByRole("button", { name: "Refresh record", exact: true })
      .click();
    await page.locator("#resolution-type").waitFor({ state: "hidden" });
    assert.equal(await page.locator("#refund-amount").count(), 0);
    approvalTypes = ["replacement", "refund"];
    await page
      .getByRole("button", { name: "Refresh record", exact: true })
      .click();
    await page.locator("#resolution-type").click();
    await page
      .locator(".ant-select-item-option-content")
      .getByText("Refund", { exact: true })
      .click();
    assert.equal(await page.locator("#refund-amount").inputValue(), "");
    assert.equal(await page.locator("#refund-currency").inputValue(), "USD");
    approvalTypes = ["replacement"];
    noReturn = true;
    caseApproved = true;
    await page.reload();
    await page
      .getByText(
        "Complete shipment in the replacement fulfillment workspace. No return is required.",
        { exact: true },
      )
      .waitFor();
    assert.equal(
      await page.getByRole("button", { name: "ship", exact: true }).count(),
      0,
    );
    assert.equal(
      await page.getByRole("button", { name: "complete", exact: true }).count(),
      0,
    );
    historical = true;
    noReturn = false;
    caseApproved = false;
    await page.reload();
    await page.getByText("Refund amount:", { exact: false }).waitFor();
    assert.match(await page.locator("#resolution-card").innerText(), /12\.34/);
    // AC-07: the ordinary case CSV is independent of disabled refund creation.
    enabled = false;
    const casesLoaded = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/admin/cases",
    );
    await page.goto(base + "/cases");
    await casesLoaded;
    const csv = page
      .waitForEvent("download", { timeout: 10000 })
      .catch(async (error) => {
        console.error(
          "Case CSV download failed",
          JSON.stringify({ caseCsvExports, errors }),
          await page.locator("body").innerText(),
        );
        throw error;
      });
    await Promise.all([
      csv,
      page
        .getByRole("button", { name: /Export CSV/i })
        .click({ timeout: 5000 }),
    ]);
    assert.equal(caseCsvExports, 1);
    configMissing = true;
    enabled = true;
    await page.goto(base + "/exports");
    await page.getByText("historical-test-batch", { exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "New Export", exact: true })
        .count(),
      0,
    );
    assert.equal(writes, 0);
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        passed: true,
        checks: 15,
        businessWrites: writes,
        accessCalls,
        base,
      }),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

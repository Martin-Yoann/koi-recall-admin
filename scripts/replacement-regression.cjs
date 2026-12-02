/* eslint-disable @typescript-eslint/no-require-imports -- This .cjs regression runner uses Node.js CommonJS. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const base = process.env.VERIFICATION_BASE || "http://localhost:3106";
const reference = "KOI-TEST-12345678";
const sku = "CDM-CMUL-4ML-018-CT-05";
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1520, height: 900 },
    });
    await context.addInitScript(() =>
      localStorage.setItem(
        "koi_admin_session",
        JSON.stringify({
          token: "test",
          expiresAt: "2099-01-01T00:00:00Z",
          role: "ADMIN",
          staffUserId: "00000000-0000-4000-8000-000000000001",
          name: "Owner",
          email: "admin@koi-platform.com",
          initials: "OW",
        }),
      ),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const runtime = [];
    page.on("pageerror", (e) => runtime.push(e.message));
    let exports = 0,
      shipments = 0,
      corrections = 0,
      commits = 0;
    const posts = [];
    let owner = true;
    let grants = [
      "case.queue.read",
      "case.detail.read_pii_raw",
      "replacement.export",
      "replacement.shipment.write",
      "replacement.shipment.correct",
      "staff.manage",
      "campaign.publish",
    ];
    let row = {
      caseReference: reference,
      campaignId: "00000000-0000-4000-8000-000000000002",
      campaignSlug: "test",
      caseStatus: "approved",
      stage: "pending",
      blockers: [],
      version: 1,
      workflowVersion: "no_return_v1",
      replacementPolicy: {
        workflowVersion: "no_return_v1",
        returnRequired: false,
        replacementSku: sku,
        replacementName: "Test replacement product",
        quantityRule: "approved_quantity",
        defaultCarrierCode: "test",
      },
      replacementItems: [
        {
          lineId: "00000000-0000-4000-8000-000000000003",
          replacementSku: sku,
          replacementName: "Test replacement product",
          quantity: 3,
        },
      ],
      carrierCode: null,
      carrierName: null,
      trackingNumber: null,
      shippedAt: null,
      shipmentId: null,
      shipmentRevision: 0,
      notificationStatus: null,
    };
    await context.route("**/*", async (route) => {
      const req = route.request(),
        u = new URL(req.url());
      if (u.origin === base) return route.continue();
      const headers = {
        "access-control-allow-origin": base,
        "access-control-allow-methods": "*",
        "access-control-allow-headers": "*",
      };
      if (req.method() === "OPTIONS")
        return route.fulfill({ status: 204, headers });
      let data = {},
        status = 200,
        contentType = "application/json";
      const p = u.pathname;
      if (p === "/admin/sessions/refresh")
        data = {
          token: "test",
          sessionId: "test-session",
          expiresAt: "2099-01-01T00:00:00Z",
          staffUserId: "00000000-0000-4000-8000-000000000001",
          role: "ADMIN",
          displayName: "Owner",
        };
      else if (p === "/admin/access")
        data = {
          revision: 1,
          roles: { ADMIN: { name: "Admin", permissions: [] } },
          permissionNames: {},
          isOwner: owner,
          permissions: grants,
          operationalConfig: { refundExportCreationEnabled: false },
        };
      else if (p === "/admin/shipping-carriers")
        data = {
          items: [
            {
              code: "test",
              name: "Test carrier",
              enabled: true,
              officialHosts: ["carrier.example"],
              trackingUrlTemplate:
                "https://carrier.example/track?n={trackingNumber}",
              trackingHomepageUrl: null,
            },
          ],
        };
      else if (p === "/admin/replacements/export") {
        assert.deepEqual(req.postDataJSON(), {
          filter: { stage: "pending" },
          template: false,
        });
        exports++;
        contentType = "text/csv";
        data =
          "\ufeffcase_reference,replacement_sku,quantity\r\n" +
          reference +
          "," +
          sku +
          ",3\r\n";
      } else if (p === "/admin/replacements") {
        const items = u.searchParams.get("stage") === row.stage ? [row] : [];
        data = { items, total: items.length, page: 1, pageSize: 25 };
      } else if (p.endsWith("/resolution/replacement-items")) {
        const b = req.postDataJSON();
        posts.push(b);
        row = { ...row, replacementItems: b.items, version: row.version + 1 };
        data = { resolution: row };
      } else if (p.endsWith("/shipment/correction")) {
        corrections++;
        const b = req.postDataJSON();
        posts.push(b);
        assert.ok(req.headers()["idempotency-key"]);
        row = {
          ...row,
          trackingNumber: b.trackingNumber,
          version: row.version + 1,
          shipmentRevision: 2,
        };
        data = {
          outcome: "recorded",
          resolution: row,
          shipmentId: "shipment",
          shipmentRevision: 2,
        };
      } else if (p === `/admin/replacements/${reference}/shipment`) {
        shipments++;
        const b = req.postDataJSON();
        posts.push(b);
        assert.ok(req.headers()["idempotency-key"]);
        row = {
          ...row,
          stage: "shipped",
          shipmentId: "shipment",
          shipmentRevision: 1,
          version: row.version + 1,
          carrierCode: b.carrierCode,
          carrierName: "Test carrier",
          trackingNumber: b.trackingNumber,
          shippedAt: "2026-11-30T01:00:00Z",
          notificationStatus: "queued",
        };
        data = {
          outcome: "recorded",
          resolution: row,
          shipmentId: "shipment",
          shipmentRevision: 1,
        };
      } else if (p.endsWith("/preview"))
        data = {
          id: "00000000-0000-4000-8000-000000000010",
          expiresAt: "2099-01-01T00:00:00Z",
          rows: [
            {
              rowNumber: 1,
              caseReference: reference,
              valid: true,
              errorCode: null,
            },
            {
              rowNumber: 2,
              caseReference: "KOI-TEST-00000000",
              valid: false,
              errorCode: "invalid_or_not_ready",
            },
          ],
        };
      else if (p.endsWith("/commit")) {
        commits++;
        status = 202;
        data = { id: "00000000-0000-4000-8000-000000000010", status: "queued" };
      } else if (p.includes("/replacement-shipment-imports/"))
        data = {
          id: "00000000-0000-4000-8000-000000000010",
          status: "completed",
          total: 2,
          completed: 2,
          rows: [
            { rowNumber: 1, outcome: "recorded", errorCode: null },
            {
              rowNumber: 2,
              outcome: "validation_error",
              errorCode: "invalid_or_not_ready",
            },
          ],
        };
      else if (p === "/admin/cases") data = { cases: [], items: [], total: 0 };
      else data = { items: [], cases: [], total: 0 };
      return route.fulfill({
        status,
        headers,
        contentType,
        body: typeof data === "string" ? data : JSON.stringify(data),
      });
    });
    await page.goto(base + "/replacements");
    await page
      .getByRole("heading", { name: "Replacement fulfillment" })
      .waitFor();
    await page
      .getByRole("button", { name: "Record shipment", exact: true })
      .waitFor();
    let download = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Download current filter for dispatch" })
      .click();
    await download;
    assert.equal(exports, 1);
    await page
      .getByRole("button", { name: "Record shipment", exact: true })
      .waitFor();
    download = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Download current filter for dispatch" })
      .click();
    await download;
    assert.equal(exports, 2);
    assert.equal(shipments, 0);
    await page.getByRole("button", { name: "Confirm quantity" }).click();
    await page.getByLabel("Approved replacement quantity").fill("4");
    await page
      .getByRole("button", { name: "Confirm replacement item and quantity" })
      .click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(posts[0].items[0].quantity, 4);
    assert.equal(posts[0].items[0].replacementSku, sku);
    await page
      .getByRole("button", { name: "Record shipment", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByLabel("Tracking number", { exact: true })
      .fill("000AbC123");
    await page
      .getByRole("button", { name: "Confirm shipment and notify" })
      .click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(shipments, 1);
    assert.equal(row.trackingNumber, "000AbC123");
    await page.getByRole("tab", { name: "Shipped", exact: true }).click();
    await page.getByText("000AbC123", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Correct", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByLabel("Tracking number", { exact: true })
      .fill("000Correct456");
    await page
      .getByLabel("Correction reason")
      .fill("The carrier confirmed the corrected tracking number.");
    await page
      .getByRole("button", { name: "Save correction and notify" })
      .click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(corrections, 1);
    assert.equal(shipments, 1);
    await page.getByRole("button", { name: "Import tracking" }).click();
    await page
      .getByRole("dialog")
      .locator("input[type=file]")
      .setInputFiles({
        name: "tracking.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "case_reference,carrier_code,tracking_number\n" +
            reference +
            ",test,000ABC123",
        ),
      });
    await page.getByText("1 valid · 1 invalid", { exact: false }).waitFor();
    assert.equal(commits, 0);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close", exact: true })
      .click();
    assert.equal(commits, 0);
    await page.getByRole("button", { name: "Import tracking" }).click();
    await page
      .getByRole("dialog")
      .locator("input[type=file]")
      .setInputFiles({
        name: "tracking.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "case_reference,carrier_code,tracking_number\n" +
            reference +
            ",test,000ABC123",
        ),
      });
    await page.getByRole("button", { name: "Confirm 1 valid rows" }).click();
    await page.getByText("recorded", { exact: true }).waitFor();
    assert.equal(commits, 1);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close", exact: true })
      .click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    if (process.env.REPLACEMENT_SCREENSHOT_PATH)
      await page.screenshot({
        path: process.env.REPLACEMENT_SCREENSHOT_PATH,
        fullPage: true,
      });
    owner = false;
    grants = ["case.queue.read", "replacement.export"];
    row = { ...row, stage: "pending" };
    await page.reload();
    await page
      .getByRole("heading", { name: "Replacement fulfillment" })
      .waitFor();
    await page
      .getByRole("button", { name: "Download current filter for dispatch" })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Download current filter for dispatch" })
        .isDisabled(),
      true,
    );
    assert.equal(
      await page.getByRole("button", { name: "Carrier settings" }).count(),
      0,
    );
    assert.deepEqual(runtime, []);
    console.log(
      "PASS admin repeated export, explicit approved quantity, leading-zero shipment, correction, preview close without commit and explicit valid-row commit",
    );
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

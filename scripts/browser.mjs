import { chromium } from "playwright";
import assert from "node:assert/strict";
export async function browserTest(origin, key) {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  try {
    const tab = await browser.newPage({
      viewport: { width: 1360, height: 885 },
    });
    const board = await browser.newPage();
    await board.goto(origin + "/dashboard");
    await board.getByText("No leads received yet").waitFor();
    await board.getByText("Show all providers").click();
    await board.getByText("Provider 8", { exact: true }).waitFor();
    await board.getByText("Hide empty providers").click();
    await tab.goto(origin + "/request-service");
    if (process.env.PREVIEW)
      await tab.screenshot({ path: process.env.PREVIEW, fullPage: true });
    await tab.setViewportSize({ width: 375, height: 800 });
    assert.equal(
      await tab.evaluate(() => document.documentElement.scrollWidth),
      375,
    );
    await tab.getByLabel("Customer name").fill("Browser Demo");
    await tab.getByLabel("Mobile number").fill("9123456789");
    await tab.getByLabel("City").fill("Bengaluru");
    await tab
      .getByLabel("Description of requirement")
      .fill("Test live dashboard");
    await tab.getByText("Submit enquiry").click();
    await tab.getByText("Request received").waitFor({ timeout: 5000 });
    await board.getByText("Browser Demo").first().waitFor({ timeout: 9000 });
    assert.equal(await board.getByText("Browser Demo").count(), 3);
    assert.equal(await board.locator(".grid section").count(), 3);
    await tab.getByText("View request").click();
    await tab.locator("article").nth(2).waitFor();
    await tab.getByText("Make another request").click();
    assert.equal(await tab.getByLabel("Customer name").inputValue(), "");
    await tab.goto(origin + "/test-tools");
    await tab.getByLabel("Test tools key").fill(key);
    await tab.getByText("Unlock tools").click();
    const click = (name) =>
      tab.getByRole("button", { name, exact: true }).first().click();
    const status = (pattern) =>
      tab
        .getByRole("status")
        .filter({ hasText: pattern })
        .waitFor({ timeout: 10000 });
    await click("Older payments");
    await tab.getByText(/11–20 of 20/).waitFor({ timeout: 6000 });
    await tab.getByLabel("Pending payment").selectOption({ index: 1 });
    await click("Failure");
    await status(/Payment failed/);
    await click("Older events");
    await tab.getByText("Page 2", { exact: false }).waitFor({ timeout: 6000 });
    await click("Newer events");
    await tab.getByText("Create payment").click();
    await tab.getByText("Invalid signature", { exact: true }).click();
    await tab
      .getByText("Invalid webhook signature.")
      .waitFor({ timeout: 5000 });
    await tab.getByText("Duplicate", { exact: true }).click();
    await tab.getByText(/Duplicate rejected/).waitFor({ timeout: 5000 });
    await click("20 at once");
    await status(/9 assigned · 11 pending · 0 errors/);
    await click("Create payment");
    await click("Success");
    await status(/Payment confirmed/);
    await click("Retry");
    await status(/has reached quota/);
    await tab.getByLabel("Service", { exact: true }).selectOption("2");
    await tab.getByLabel("Simulate notification failure").check();
    await click("Generate 1 lead");
    await status(/1 with failed/);
    await click("Resend");
    await status(/3 notifications sent/);
    await tab.getByLabel("Simulate notification failure").uncheck();
    await click("10 at once");
    await status(/9 assigned · 1 pending/);
    await board.getByLabel("Filter leads by service").selectOption("1");
    await board.getByRole("button", { name: "Next" }).click({ timeout: 8000 });
    await board.getByText(/Page 2 of 5/).waitFor({ timeout: 6000 });
    await board.getByLabel("Search leads").fill("Service 2");
    await board.getByText("No matching requests").waitFor();
    await board.getByText("Clear filters").click();
    await board.getByLabel("Search leads").fill("+91 91234-56789");
    await board.getByText("1 request across 3 providers").waitFor();
    await board.waitForFunction(
      () =>
        document.querySelectorAll("article").length === 3 &&
        Array.from(document.querySelectorAll("article")).every((a) =>
          a.textContent.includes("Browser Demo"),
        ),
      undefined,
      { timeout: 7000 },
    );
  } finally {
    await browser.close();
  }
}

import { test, expect } from "@playwright/test";

// Exercise the flight on the native GPU on macOS. The headless shell's
// software rasterizer can spend more than a second on a single WebGL frame.
if (process.platform === "darwin" && !process.env.NO_WEBGL) {
  test.use({ channel: "chromium", launchOptions: { args: ["--enable-gpu", "--use-angle=metal"] } });
}

test("home lets visitors choose either version, Fun on the left and Normal on the right", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/Maker Portfolio/);
  await expect(page.getByRole("heading", { name: "Maker Portfolio" })).toBeVisible();
  const fun = page.getByRole("link", { name: /^Fun/ });
  const normal = page.getByRole("link", { name: /^Normal/ });
  await expect(fun).toHaveAttribute("href", "/fun");
  await expect(normal).toHaveAttribute("href", "/normal");
  expect((await fun.boundingBox())!.x).toBeLessThan((await normal.boundingBox())!.x);
  // Nothing heavy loads before a version is picked.
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.locator("[data-loader]")).toHaveCount(0);
});

test("picking Fun shows the red fire loader until the flight is ready", async ({ page }) => {
  test.skip(!!process.env.NO_WEBGL, "The text journal has no flight to wait for.");
  await page.goto("/");
  await page.getByRole("link", { name: /^Fun/ }).click();
  await expect(page).toHaveURL(/\/fun$/);
  await expect(page.locator("[data-loader][data-palette='inferno']")).toBeVisible();
  await expect(page.locator("[data-fire][data-running]")).toHaveCount(1);
  await page.waitForSelector("html[data-fun-loader-done]", { state: "attached", timeout: 16000 });
  await expect(page.locator("[data-loader]")).toHaveCount(0, { timeout: 3000 });
  await expect(page.getByRole("heading", { level: 1, name: /^At the end of September/ })).toBeVisible();
});

test("Fun shows the chapter index and lets visitors browse the real build photos", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^Fun/ }).click();
  await expect(page).toHaveURL(/\/fun$/);
  await expect(page.locator("[data-loader]")).toHaveCount(0, { timeout: 20000 });
  const chapters = page.locator("summary").filter({ hasText: "Chapters" });
  await expect(page.getByRole("navigation", { name: "Chapters" })).toBeVisible();
  await chapters.focus();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation", { name: "Chapters" })).toBeHidden();
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "The build", exact: true }).click();
  await expect(page).toHaveURL(/\/fun#process$/);
  await expect(page.locator("#process")).toBeFocused();
  await expect(page.locator("[aria-label='Chapter 3 of 5, The build']")).toBeVisible();
  await page.getByRole("button", { name: "Band Saw Cuts", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Band Saw Cuts", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Photo 5: Ms\. Bernstein cutting/ }).click();
  await expect(page.locator("#build-stage figcaption")).toContainText("5 / 5");
  await expect(page.locator("#build-stage figure img")).toHaveJSProperty("complete", true);
  expect(await page.locator("#build-stage figure img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Normal", exact: true }).click();
  await expect(page).toHaveURL(/\/normal$/);
  await expect(page.locator("[data-loader]")).toHaveCount(0, { timeout: 20000 });
  await expect(page.getByRole("heading", { name: "Maker Portfolio" })).toBeVisible();
  await page.getByRole("link", { name: "Versions" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("link", { name: /^Normal/ }).click();
  await expect(page).toHaveURL(/\/normal$/);
  await expect(page.locator("[data-loader]")).toHaveCount(0);
});

test("scrolling back from the end retraces the Fun chapters", async ({ page }) => {
  test.skip(!!process.env.NO_WEBGL, "The text journal has a separate layout.");
  await page.goto("/fun#finish");
  await expect(page.locator("[data-loader]")).toHaveCount(0, { timeout: 20000 });
  // The server-rendered journal also includes every chapter as an h2.
  // Wait until the camera is driving the single active heading before scrolling.
  await expect(page.getByRole("heading", { level: 1, name: /^I pushed too hard/ })).toBeVisible();
  await page.mouse.wheel(0, 30000);
  await expect(page.getByRole("heading", { level: 1, name: /^I am proud/ })).toBeVisible();
  await expect(page.locator("[aria-label='Chapter 5 of 5, Projects']")).toBeVisible();
  await page.mouse.wheel(0, -30000);
  await expect(page.getByRole("heading", { name: /^At the end of September/ })).toBeVisible();
  await expect(page.locator("[aria-label='Chapter 1 of 5, Workbench']")).toBeVisible();
});

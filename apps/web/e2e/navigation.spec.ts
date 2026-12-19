import { test, expect } from "@playwright/test";
import {
  NAV_LINKS,
  ROUTES,
  attachRuntimeGuards,
  assertCleanRuntime,
  mainNav,
  menuToggle,
} from "./helpers";

const HOME_H1 = ROUTES[0].h1;

test.describe("Desktop navigation", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("primary nav links navigate and set active state", async ({ page }) => {
    const issues = attachRuntimeGuards(page);
    await page.goto("/", { waitUntil: "networkidle" });

    const nav = mainNav(page);
    await expect(nav.getByRole("link", { name: "Trang chủ" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    for (const link of NAV_LINKS) {
      if (link.href === "/") continue;
      await nav.getByRole("link", { name: link.name }).click();
      await page.waitForURL(`**${link.href}`);
      await expect(
        mainNav(page).getByRole("link", { name: link.name }),
      ).toHaveAttribute("aria-current", "page");
      // Home must not remain current on other routes.
      await expect(
        mainNav(page).getByRole("link", { name: "Trang chủ" }),
      ).not.toHaveAttribute("aria-current", "page");
    }

    assertCleanRuntime(issues, "desktop-nav");
  });

  test("browser back/forward restores route", async ({ page }) => {
    const issues = attachRuntimeGuards(page);
    await page.goto("/", { waitUntil: "networkidle" });
    await mainNav(page).getByRole("link", { name: "Chợ online" }).click();
    await page.waitForURL("**/cho-online");
    await page.goBack();
    await page.waitForURL((url) => url.pathname === "/");
    await expect(page.locator("h1")).toHaveText(HOME_H1);
    await page.goForward();
    await page.waitForURL("**/cho-online");
    await expect(page.locator("h1")).toHaveText("Chợ online");
    assertCleanRuntime(issues, "history");
  });
});

test.describe("Mobile navigation", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("short screens can reach language links and resizing unlocks the page", async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 });
    await page.goto("/cho-online?sort=newest", { waitUntil: "networkidle" });
    await menuToggle(page).click();
    const language = mainNav(page).getByRole("link", { name: "Chuyển sang Tiếng Anh" });
    await language.scrollIntoViewIfNeeded();
    await expect(language).toBeInViewport();
    await language.click();
    await expect(page).toHaveURL(/\/en\/marketplace\?sort=newest$/);

    await menuToggle(page).click();
    await expect(page.locator("body")).toHaveCSS("overflow-y", "hidden");
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(menuToggle(page)).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("body")).not.toHaveCSS("overflow-y", "hidden");
    await page.setViewportSize({ width: 375, height: 667 });
    await expect(menuToggle(page)).toHaveAttribute("aria-expanded", "false");
  });

  test("menu opens, closes, Escape returns focus, route closes menu", async ({
    page,
  }) => {
    const issues = attachRuntimeGuards(page);
    await page.goto("/", { waitUntil: "networkidle" });

    const toggle = menuToggle(page);
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    // Open
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const homeLink = mainNav(page).getByRole("link", { name: "Trang chủ" });
    await expect(homeLink).toBeVisible();

    // Escape closes + focus returns to toggle
    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();

    // Open again and navigate — menu must not stay open
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await mainNav(page).getByRole("link", { name: "Dịch vụ" }).click();
    await page.waitForURL("**/dich-vu");
    await expect(menuToggle(page)).toHaveAttribute("aria-expanded", "false");
    // Links are hidden when closed on mobile
    await expect(
      mainNav(page).getByRole("link", { name: "Trang chủ" }),
    ).toBeHidden();

    // Close via toggle click (header stays above backdrop)
    await menuToggle(page).click();
    await expect(menuToggle(page)).toHaveAttribute("aria-expanded", "true");
    await menuToggle(page).click();
    await expect(menuToggle(page)).toHaveAttribute("aria-expanded", "false");

    // Backdrop dismiss also closes
    await menuToggle(page).click();
    await expect(menuToggle(page)).toHaveAttribute("aria-expanded", "true");
    // Click low on the backdrop rather than at its centre: the backdrop spans
    // the whole area under the header, and the open drawer covers its middle,
    // so a default centre-click lands on the drawer instead. Users tap the
    // dimmed strip below the drawer, which is what this targets.
    await page
      .getByRole("button", { name: "Đóng menu điều hướng" })
      .click({ position: { x: 20, y: 700 } });
    await expect(menuToggle(page)).toHaveAttribute("aria-expanded", "false");
    await expect(menuToggle(page)).toBeFocused();

    assertCleanRuntime(issues, "mobile-nav");
  });
});

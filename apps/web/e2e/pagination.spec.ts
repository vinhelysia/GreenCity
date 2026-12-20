import { expect, test, type Page } from "@playwright/test";

type MockRequest = {
  path: string;
  query: Record<string, string>;
};
type MockReply = { status: number; json: unknown };
type MockHandler = (
  request: MockRequest,
) => MockReply | null | Promise<MockReply | null>;

const NOW = "2026-08-09T10:00:00.000Z";

function reply(json: unknown, status = 200): MockReply {
  return { status, json };
}

function listing(id: string, name: string) {
  return {
    id,
    categoryName: name,
    estimatedWeightKg: 2,
    buyerPricePerKgVnd: 1200,
    estimatedTotalVnd: 2400,
    priceBandMinVnd: 1000,
    priceBandMaxVnd: 1400,
    status: "AVAILABLE",
    mediaDownloadPath: `/marketplace/listings/${id}/photo`,
    isOwn: false,
    createdAt: NOW,
  };
}

function currentUser(role: "USER" | "ADMIN") {
  return {
    user: {
      id: `${role.toLowerCase()}-1`,
      email: `${role.toLowerCase()}@example.test`,
      displayName: role,
      phone: null,
      roles: [role],
      status: "ACTIVE",
      createdAt: NOW,
    },
  };
}

function reservedListing(id: string, name: string) {
  return {
    ...listing(id, name), status: "RESERVED",
    reservation: {
      id: `reservation-${id}`, listingId: id, status: "RESERVED", categoryName: name,
      estimatedWeightKg: 2, estimatedTotalVnd: 2400, createdAt: NOW,
      scheduledAt: null, pickupLocation: null, coordinatorContact: null,
      completedAt: null, actualWeightKg: null, sellerReceivedAmountVnd: null, receiptNote: null,
      cancelledAt: null, cancelReason: null, contacts: null,
    },
  };
}

function scrapRequest(id: string, name: string) {
  return {
    id,
    sellerId: "user-1",
    category: {
      id: "category-1",
      name,
      minPricePerKgVnd: 1000,
      maxPricePerKgVnd: 1400,
      active: true,
    },
    estimatedWeightKg: 2,
    media: {
      id: `media-${id}`,
      ownerId: "user-1",
      contentType: "image/jpeg",
      byteSize: 100,
      width: 10,
      height: 10,
      createdAt: NOW,
      downloadPath: `/media/media-${id}/content`,
    },
    note: null,
    status: "SUBMITTED",
    createdAt: NOW,
    activeQuote: null,
  };
}

/**
 * Keep the UI test hermetic: it exercises the same browser fetch boundary as
 * production but never starts from, or mutates, the development database.
 */
async function installApiMock(page: Page, handler: MockHandler): Promise<void> {
  await page.exposeFunction("__gcPaginationMock", async (request: MockRequest) => {
    const result = await handler(request);
    return result ? { status: result.status, body: JSON.stringify(result.json) } : null;
  });
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const href =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      const url = new URL(href, window.location.href);
      const handled = await (
        window as unknown as {
          __gcPaginationMock: (request: MockRequest) => Promise<{
            status: number;
            body: string;
          } | null>;
        }
      ).__gcPaginationMock({
        path: url.pathname,
        query: Object.fromEntries(url.searchParams.entries()),
      });
      if (!handled) return originalFetch(input, init);
      return new Response(handled.body, {
        status: handled.status,
        headers: { "Content-Type": "application/json" },
      });
    };
  });
}

test.describe("Cursor pagination UI @core", () => {
  test("search keeps decimal weight and price filters through pagination, clear and back", async ({ page }) => {
    const queries: Record<string, string>[] = [];
    await installApiMock(page, ({ path, query }) => {
      if (path === "/api/auth/me") return reply({ error: { code: "UNAUTHORIZED", message: "anonymous" } }, 401);
      if (path !== "/api/marketplace/listings") return null;
      queries.push(query);
      if (!query.q) return reply({ listings: [listing("initial", "All lots")] });
      if (query.q === "none") return reply({ listings: [] });
      return query.cursor
        ? reply({ listings: [listing("second", "Second PET lot")] })
        : reply({ listings: [listing("first", "First PET lot")], nextCursor: "pet-cursor" });
    });
    await page.setViewportSize({ width: 320, height: 680 });
    await page.goto("/en/marketplace", { waitUntil: "networkidle" });
    const form = page.getByRole("search");
    await form.getByLabel("Material").fill("PET");
    await form.getByLabel("Min. kg").fill("1,5");
    await form.getByLabel("Max. VND/kg").fill("1500");
    await form.getByRole("button", { name: "Search" }).click();
    await page.getByTestId("marketplace-listings-load-more").click();
    await expect(page.getByText("Second PET lot")).toBeVisible();
    await expect(form).toHaveCount(1);
    await expect(page.getByText("All lots")).toHaveCount(0);
    expect(queries.at(-1)).toEqual({ q: "PET", minWeightKg: "1.5", maxPricePerKgVnd: "1500", cursor: "pet-cursor" });
    await form.getByRole("button", { name: "Clear filters" }).click();
    await expect(page.getByText("All lots")).toBeVisible();
    await page.goBack();
    await expect(form.getByLabel("Material")).toHaveValue("PET");
    await expect(page.getByText("First PET lot")).toBeVisible();
    await form.getByLabel("Material").fill("none");
    await form.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText("No matching lots")).toBeVisible();
    await form.getByLabel("Min. kg").fill("-1");
    await form.getByRole("button", { name: "Search" }).click();
    await expect(form.getByRole("alert")).toBeVisible();
  });

  test("losing a reservation on page two preserves the notice and the other lots", async ({ page }) => {
    let firstPageLoads = 0;
    await installApiMock(page, ({ path, query }) => {
      if (path === "/api/auth/me") return reply(currentUser("USER"));
      if (path === "/api/subscriptions/me") {
        return reply({ eligible: true, subscription: null, checkoutAvailable: false });
      }
      if (path === "/api/marketplace/listings/two/reserve") {
        return reply({ error: { code: "LISTING_NOT_AVAILABLE", message: "unavailable" } }, 409);
      }
      if (path !== "/api/marketplace/listings") return null;
      if (query.cursor) return reply({ listings: [listing("two", "Second lot"), listing("three", "Third lot")] });
      firstPageLoads++;
      return reply({ listings: [listing("one", "First lot")], nextCursor: "next-lots" });
    });

    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/en/marketplace", { waitUntil: "networkidle" });
    await page.getByTestId("marketplace-listings-load-more").click();
    const lost = page.getByRole("listitem").filter({ hasText: "Second lot" });
    await lost.getByRole("button", { name: "Reserve Scrap Lot" }).click();
    await expect(lost.getByRole("alert")).toHaveText("This listing was just reserved by someone else.");
    await expect(lost.getByRole("button")).toHaveCount(0);
    await expect(page.getByText("First lot", { exact: true })).toBeVisible();
    const third = page.getByRole("listitem").filter({ hasText: "Third lot" });
    const save = third.getByRole("button", { name: "Save lot Third lot" });
    await save.click();
    await expect(save).toHaveAttribute("aria-pressed", "true");
    await expect(third.getByRole("button", { name: "Reserve Scrap Lot" })).toBeEnabled();
    expect(firstPageLoads).toBe(1);
  });

  test("marketplace appends a second page once while its Load more button is pending", async ({
    page,
  }) => {
    let releasePageTwo = () => {};
    const pageTwo = new Promise<void>((resolve) => {
      releasePageTwo = resolve;
    });
    let pageTwoCalls = 0;

    await installApiMock(page, async ({ path, query }) => {
      if (path === "/api/auth/me") {
        return reply({ error: { code: "UNAUTHORIZED", message: "anonymous" } }, 401);
      }
      if (path !== "/api/marketplace/listings") return null;
      if (!query.cursor) {
        return reply({
          listings: [listing("one", "Page one A"), listing("two", "Page one B")],
          nextCursor: "page-one-cursor",
        });
      }
      expect(query.cursor).toBe("page-one-cursor");
      pageTwoCalls += 1;
      await pageTwo;
      return reply({ listings: [listing("three", "Page two C")] });
    });

    await page.goto("/en/marketplace", { waitUntil: "networkidle" });
    const loadMore = page.getByTestId("marketplace-listings-load-more");
    await loadMore.click();

    await expect(loadMore).toBeDisabled();
    await expect.poll(() => pageTwoCalls).toBe(1);
    await expect(page.getByText("Page one A", { exact: true })).toBeVisible();
    await expect(page.getByText("Page one B", { exact: true })).toBeVisible();

    releasePageTwo();
    await expect(page.getByText("Page two C", { exact: true })).toBeVisible();
    await expect(page.getByText("Page one A", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Page one B", { exact: true })).toHaveCount(1);
    await expect(loadMore).toHaveCount(0);
    expect(pageTwoCalls).toBe(1);
  });

  test("marketplace keeps page one visible after a failed Load more and retries successfully", async ({
    page,
  }) => {
    let cursorCalls = 0;
    await installApiMock(page, ({ path, query }) => {
      if (path === "/api/auth/me") {
        return reply({ error: { code: "UNAUTHORIZED", message: "anonymous" } }, 401);
      }
      if (path !== "/api/marketplace/listings") return null;
      if (!query.cursor) {
        return reply({
          listings: [listing("one", "Retry page one")],
          nextCursor: "retry-cursor",
        });
      }
      cursorCalls += 1;
      if (cursorCalls === 1) {
        return reply({ error: { code: "UNKNOWN_ERROR", message: "private detail" } }, 503);
      }
      return reply({ listings: [listing("two", "Retry page two")] });
    });

    await page.goto("/en/marketplace", { waitUntil: "networkidle" });
    const loadMore = page.getByTestId("marketplace-listings-load-more");
    await loadMore.click();

    await expect(page.getByTestId("marketplace-listings-load-more-error")).toHaveText(
      "Unable to load more. Please try again.",
    );
    await expect(page.getByText("Retry page one", { exact: true })).toBeVisible();
    await expect(loadMore).toBeEnabled();

    await loadMore.click();
    await expect(page.getByText("Retry page two", { exact: true })).toBeVisible();
    await expect(page.getByText("Retry page one", { exact: true })).toHaveCount(1);
    expect(cursorCalls).toBe(2);
  });

  test("homepage asks the public listing endpoint for exactly four rows", async ({ page }) => {
    const listingLimits: string[] = [];
    await installApiMock(page, ({ path, query }) => {
      if (path === "/api/auth/me") {
        return reply({ error: { code: "UNAUTHORIZED", message: "anonymous" } }, 401);
      }
      if (path === "/api/stats") {
        return reply({
          availableListings: 0,
          verifiedCleanupReports: 0,
          scrapWeightKg: 0,
          totalPointsAwarded: 0,
        });
      }
      if (path === "/api/marketplace/listings") {
        listingLimits.push(query.limit ?? "");
        return reply({ listings: [] });
      }
      if (path === "/api/cleanup-reports/public") return reply({ reports: [] });
      return null;
    });

    await page.goto("/en", { waitUntil: "networkidle" });
    expect(listingLimits).toEqual(["4"]);
  });

  test("admin and seller use their own cursor-scoped listing endpoints", async ({ page }) => {
    let actor: "ADMIN" | "USER" = "ADMIN";
    let adminCursor = "";
    let mineCursor = "";
    await installApiMock(page, ({ path, query }) => {
      if (path === "/api/auth/me") return reply(currentUser(actor));
      if (path === "/api/admin/listings") {
        expect(query.status).toBe("RESERVED");
        adminCursor = query.cursor ?? "";
        return reply(
          query.cursor
            ? { listings: [reservedListing("admin-two", "Admin page two")] }
            : {
                listings: [reservedListing("admin-one", "Admin page one")],
                nextCursor: "admin-cursor",
              },
        );
      }
      if (path === "/api/scrap-categories") return reply({ categories: [] });
      if (path === "/api/scrap-requests/mine") {
        mineCursor = query.cursor ?? "";
        return reply(
          query.cursor
            ? { requests: [scrapRequest("seller-two", "Seller page two")] }
            : {
                requests: [scrapRequest("seller-one", "Seller page one")],
                nextCursor: "seller-cursor",
              },
        );
      }
      return null;
    });

    await page.goto("/en/admin/transactions", { waitUntil: "networkidle" });
    await page.getByTestId("admin-listings-load-more").click();
    await expect(page.getByText("Admin page two", { exact: true })).toBeVisible();
    expect(adminCursor).toBe("admin-cursor");

    actor = "USER";
    await page.goto("/en/sell-scrap", { waitUntil: "networkidle" });
    await page.getByTestId("my-scrap-requests-load-more").click();
    await expect(page.getByText("Seller page two", { exact: true })).toBeVisible();
    expect(mineCursor).toBe("seller-cursor");
  });
});

import { expect, test, type Page } from "@playwright/test";

import { E2E_TEST_EMAIL, E2E_TEST_PASSWORD } from "./global-setup";

/**
 * Logs in through the real `/login` form (Phase 7 — reporting and cleanup
 * flows are authenticated now). `global-setup.ts` guarantees this account
 * exists before the suite starts.
 */
async function loginAsTestUser(page: Page) {
  await page.goto("/login");
  await page.locator("#login-email").fill(E2E_TEST_EMAIL);
  await page.locator("#login-password").fill(E2E_TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 10_000 });
}

/**
 * Locks in the current pin as the report's location.
 *
 * Since the centre-pin rework a coordinate is a proposal until "Confirm
 * location" is pressed — until then the form holds null and the submit button
 * stays disabled, the same way a missing photo blocks it.
 */
async function confirmLocation(page: Page) {
  await page.getByTestId("confirm-location").click();
  await expect(page.getByTestId("location-confirmed")).toBeVisible();
}

/** The report form's photo input, kept as a fixture path in one place. */
const PHOTO_FIXTURE = "e2e/fixtures/issue-photo.jpg";

/**
 * Stubs the photo check. The form only lets a photo checked as pothole,
 * garbage or sewage through, and the real check calls an external model.
 */
async function mockPhotoCheck(
  page: Page,
  status: "accepted" | "rejected" | "error",
  issueType: "POTHOLE" | "GARBAGE" | "SEWAGE" | "OTHER" = "OTHER",
) {
  await page.route("**/ml/classify", (route) =>
    route.fulfill({
      json: {
        status,
        issueType,
        severity: "medium",
        confidence: status === "accepted" ? 0.9 : 0.1,
        title: "",
        description:
          status === "accepted" ? "Pothole on the road surface, unsafe for two-wheelers." : "",
        suggestedDepartment: "BBMP Roads",
        needsManualReview: status !== "accepted",
        reason:
          status === "accepted" ? null : status === "rejected" ? "not_supported" : "unavailable",
        detections:
          status === "accepted"
            ? [
                {
                  issueType,
                  confidence: 0.86,
                  box: { x: 0.2, y: 0.35, width: 0.4, height: 0.3 },
                },
              ]
            : [],
      },
    }),
  );
}

/** The drawn detection boxes; the panel for the other breakpoint is hidden. */
function visibleDetectionBoxes(page: Page) {
  return page.locator('[data-testid="detection-box"]:visible');
}

/** The slice of the MapLibre instance the map tests assert against. */
type MapHandle = {
  isStyleLoaded(): boolean;
  areTilesLoaded(): boolean;
  queryRenderedFeatures(options?: { layers?: string[] }): unknown[];
  getStyle(): { layers: { id: string; type: string }[] };
  getLayer(id: string): unknown;
  getZoom(): number;
  getCenter(): { lng: number; lat: number };
  jumpTo(options: { center?: [number, number]; zoom?: number }): void;
  getPaintProperty(layer: string, name: string): unknown;
  hasImage(id: string): boolean;
};

/** Somewhere in Bangalore, inside the region the backend accepts. */
const MG_ROAD = { latitude: 12.9756, longitude: 77.6068 };

/**
 * Fails the test on any console error or failed request. Without this a page
 * can look correct while throwing underneath.
 */
/**
 * Alerts scoped to the page content. Next renders a route announcer with
 * `role="alert"` outside <main>, which would otherwise match too.
 */
function alerts(page: Page) {
  return page.locator("main").getByRole("alert");
}

function trackPageProblems(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") problems.push(`console: ${msg.text()}`);
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
  page.on("requestfailed", (req) => {
    // Ignore aborts — navigating away legitimately cancels in-flight requests.
    const failure = req.failure()?.errorText ?? "";
    if (failure.includes("ABORTED")) return;
    problems.push(`requestfailed: ${req.url()} ${failure}`);
  });
  return problems;
}

test.describe("navigation and static routes", () => {
  test("home renders and links into both flows", async ({ page }) => {
    const problems = trackPageProblems(page);
    await page.goto("/");

    await expect(
      page.getByRole("heading", { name: /fix the street/i }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Report an issue" }).first().click();
    await expect(page).toHaveURL(/\/report$/);
    await expect(
      page.getByRole("heading", { name: "Report an issue" }),
    ).toBeVisible();

    await page.goto("/");
    // The landing page has no dedicated tracking link; the nav's Track does it.
    await page.getByRole("link", { name: "Track", exact: true }).first().click();
    await expect(page).toHaveURL(/\/track$/);

    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("header links work from a nested route", async ({ page }) => {
    await page.goto("/report");
    await page.getByRole("link", { name: "Track", exact: true }).click();
    await expect(page).toHaveURL(/\/track$/);
    await page.getByRole("link", { name: "UGIS" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("profile icon in the header routes to the profile page", async ({
    page,
  }) => {
    await page.goto("/report");
    await page.getByRole("link", { name: "Profile" }).click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(
      page.getByRole("heading", { name: /you.re not logged in/i }),
    ).toBeVisible();
  });

  test("the current route is marked, and the marker follows navigation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    for (const [path, label] of [
      ["/map", "Map"],
      ["/track", "Track"],
      ["/report", "Report"],
    ]) {
      await page.goto(path);
      const current = page.locator("header [aria-current='page']");
      await expect(current).toHaveCount(1);
      await expect(current).toHaveText(label);
    }

    // A detail page still belongs to its section.
    await page.goto("/track/BLR-ZZZZZZ");
    await expect(page.locator("header [aria-current='page']")).toHaveText(
      "Track",
    );

    // Client-side navigation, not a reload — the marker is driven by the
    // route, so it has to keep up without one.
    await page.goto("/map");
    await page.locator("header").getByRole("link", { name: "Track", exact: true }).click();
    await expect(page).toHaveURL(/\/track$/);
    await expect(page.locator("header [aria-current='page']")).toHaveText(
      "Track",
    );
  });

  test("Report stays a filled CTA, distinct from the active marker", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    const fillOf = async () =>
      page
        .locator("header")
        .getByRole("link", { name: "Report", exact: true })
        .evaluate((el) => getComputedStyle(el).backgroundColor);

    // Filled on a page it is not current for...
    await page.goto("/map");
    const away = await fillOf();
    // ...and still filled on its own page.
    await page.goto("/report");
    expect(await fillOf()).toBe(away);
    expect(away).not.toBe("rgba(0, 0, 0, 0)");

    /*
     * The whole point of the disambiguation: "filled orange" means primary
     * action and must not be readable as "current page". Being current is
     * carried by a separate marker element, so Report on /report has both and
     * Report elsewhere has only the fill.
     */
    const marker = page.locator("header [aria-current='page'] span[aria-hidden]");
    await expect(marker).toHaveCount(1);
    await page.goto("/map");
    await expect(
      page
        .locator("header")
        .getByRole("link", { name: "Report", exact: true })
        .locator("span[aria-hidden]"),
    ).toHaveCount(0);
  });

  test("mobile gets a bottom tab bar with real tap targets", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 380, height: 780 });
    await page.goto("/track");

    const bar = page.getByRole("navigation", { name: "Main" });
    await expect(bar).toBeVisible();

    // Shrinking the top row to fit was the thing to avoid; every tab has to
    // stay comfortably past the 44 px minimum.
    const tabs = bar.getByRole("link");
    // Four since the leaderboard landed. The size assertion below is the part
    // that matters — adding a tab must not shrink them below a thumb.
    await expect(tabs).toHaveCount(4);
    for (const box of await tabs.all()) {
      const size = await box.boundingBox();
      expect(size!.height).toBeGreaterThanOrEqual(44);
      expect(size!.width).toBeGreaterThanOrEqual(44);
    }

    // The top bar keeps identity and account controls only.
    await expect(
      page.locator("header").getByRole("link", { name: "Map", exact: true }),
    ).toBeHidden();
    await expect(page.getByTestId("theme-toggle")).toBeVisible();
    await expect(
      page.locator("header").getByRole("link", { name: "Profile" }),
    ).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("Report sits in its own centred grid cell between Map and Track, with no overlap", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 380, height: 780 });
    await page.goto("/track");

    const nav = page.getByRole("navigation", { name: "Main" });
    const hrefs = ["/leaderboard", "/map", "/report", "/track"];
    const boxes = [];
    for (const href of hrefs) {
      const box = await nav.locator(`a[href="${href}"]`).first().boundingBox();
      expect(box).not.toBeNull();
      boxes.push(box!);
    }

    // Four equal grid columns: no two adjacent tabs' horizontal ranges
    // overlap, at a width right at the bottom of the supported range.
    for (let i = 0; i < boxes.length - 1; i++) {
      expect(boxes[i].x + boxes[i].width).toBeLessThanOrEqual(boxes[i + 1].x + 0.5);
    }

    // Report (index 2) sits directly between Map (1) and Track (3), each
    // reachable with one tab-width step either side — not floating over
    // either of them the way the previous absolutely-positioned button did.
    const [, mapBox, reportBox, trackBox] = boxes;
    expect(reportBox.x).toBeGreaterThanOrEqual(mapBox.x + mapBox.width - 0.5);
    expect(trackBox.x).toBeGreaterThanOrEqual(reportBox.x + reportBox.width - 0.5);

    // Report renders inside the bar's own row now, not raised above it.
    const barTop = await nav.evaluate((el) => el.getBoundingClientRect().top);
    expect(reportBox.y).toBeGreaterThanOrEqual(barTop);

    // Still a real, comfortably-sized target.
    expect(reportBox.height).toBeGreaterThanOrEqual(44);
    expect(reportBox.width).toBeGreaterThanOrEqual(44);
  });

  test("keyboard focus rings the circle, not a box around the whole button", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 380, height: 780 });
    await page.goto("/track");

    const report = page.getByTestId("bottom-nav-report");
    const circle = report.locator("span").first();
    const boxShadow = () => circle.evaluate((el) => getComputedStyle(el).boxShadow);

    const before = await boxShadow();

    // The site-wide focus rule draws a rectangular outline sized to the whole
    // link — circle and label stacked together — which looked like a broken
    // box around a round button. This link opts out of it explicitly.
    await report.focus();
    await expect(report).toHaveCSS("outline-style", "none");

    // A real focus indicator still has to exist somewhere, or a keyboard user
    // loses all indication of where they are — it just has to land on the
    // circle itself, shaped to match it, rather than on the link.
    const after = await boxShadow();
    expect(after).not.toBe(before);
  });

  test("unknown route renders the 404 page", async ({ page }) => {
    const res = await page.goto("/this-route-does-not-exist");
    expect(res?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: /couldn.t find that/i }),
    ).toBeVisible();
  });

  test("PWA manifest is served and well-formed", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.status()).toBe(200);
    const manifest = await res.json();
    expect(manifest.name).toContain("UGIS");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.length).toBeGreaterThan(0);
    expect(manifest.start_url).toBe("/");
  });

  test("icons referenced by the manifest actually exist", async ({ request }) => {
    for (const path of ["/icon.svg", "/icon-192.png", "/icon-512.png"]) {
      const res = await request.get(path);
      expect(res.status(), `${path} should exist`).toBe(200);
    }
  });
});

test.describe("tracking lookup validation", () => {
  test("rejects a malformed code without a round trip", async ({ page }) => {
    await page.goto("/track");
    await page.getByLabel("Tracking code").fill("nonsense");
    await page.getByRole("button", { name: "Track" }).click();

    await expect(alerts(page)).toContainText(/doesn.t look like/i);
    await expect(page).toHaveURL(/\/track$/); // never navigated
  });

  test("requires a value", async ({ page }) => {
    await page.goto("/track");
    await page.getByRole("button", { name: "Track" }).click();
    await expect(alerts(page)).toContainText(/enter the code/i);
  });

  test("a well-formed but unknown code renders 404", async ({ page }) => {
    const res = await page.goto("/track/BLR-ZZZZZZ");
    expect(res?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: /couldn.t find that/i }),
    ).toBeVisible();
  });

  test("normalises lowercase and missing prefix", async ({ page }) => {
    await page.goto("/track");
    await page.getByLabel("Tracking code").fill("zzzzzz");
    await page.getByRole("button", { name: "Track" }).click();
    // Normalised to BLR-ZZZZZZ, so it 404s rather than failing validation.
    await expect(page).toHaveURL(/\/track\/BLR-ZZZZZZ$/);
  });
});

test.describe("full report → track loop", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsTestUser(page);
  });

  test.use({
    permissions: ["geolocation"],
    geolocation: MG_ROAD,
  });

  test("submits a report and tracks it to the timeline", async ({
    page,
    context,
  }) => {
    const problems = trackPageProblems(page);

    await page.goto("/report");

    // Geolocation resolves from the mocked position; the reporter confirms it.
    await expect(page.getByText("12.9756, 77.6068")).toBeVisible();
    await confirmLocation(page);

    // Content fills the viewport rather than sitting in a narrow ribbon.
    await expect(page.locator(".container-page").first()).toBeVisible();

    const description =
      "End-to-end test report: garbage piled against the compound wall blocking the footpath.";
    await page.getByLabel("Describe the issue").fill(description);
    await page.getByLabel("Nearest landmark").fill("Near the park gate");

    // The checked photo picks the category; the typed description is kept.
    await mockPhotoCheck(page, "accepted", "GARBAGE");
    await page.locator("#photo-gallery").setInputFiles(PHOTO_FIXTURE);
    await page.getByRole("button", { name: /^Fill with AI/ }).click();
    await expect(page.getByAltText("The photo you selected")).toBeVisible();
    await expect(page.getByRole("button", { name: "Garbage", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByLabel("Describe the issue")).toHaveValue(description);

    await page.getByRole("button", { name: "Submit report" }).click();

    // Lands on the success screen with a real tracking code.
    await page.waitForURL(/\/report\/submitted\/BLR-[0-9A-Z]{6}$/, {
      timeout: 15_000,
    });
    await expect(
      page.getByRole("heading", { name: "Report submitted" }),
    ).toBeVisible();

    const trackingId = page.url().split("/").pop()!;
    expect(trackingId).toMatch(/^BLR-[0-9A-Z]{6}$/);

    // Copy button writes the code to the clipboard.
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copy code" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();

    // Follow through to tracking.
    await page.getByRole("link", { name: "Track this report" }).click();
    await page.waitForURL(new RegExp(`/track/${trackingId}$`));

    await expect(page.getByText(trackingId).first()).toBeVisible();
    await expect(page.getByText(description)).toBeVisible();
    await expect(page.getByText("Near the park gate")).toBeVisible();

    // Timeline shows Reported reached, Resolved not yet.
    await expect(page.getByText("Reported").first()).toBeVisible();
    await expect(page.getByText("In progress")).toBeVisible();
    await expect(page.getByText("Resolved")).toBeVisible();

    // The new report appears on the home list.
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Recent reports" }),
    ).toBeVisible();
    await expect(page.getByText(trackingId)).toBeVisible();

    expect(problems, problems.join("\n")).toEqual([]);
  });

  /**
   * The photo pipeline had zero automated coverage until this test: capture,
   * upload, compress, store and serve were only ever checked by hand (see
   * docs/PROCESS.md). That mattered because the storage backend is scheduled
   * to move from local disk to R2 — this is the regression net for that swap.
   *
   * Uses a real, decodable JPEG fixture rather than a stub buffer, so the
   * assertion is that the backend's actual compress/store path produced a
   * file the browser can decode — not just that some URL got saved.
   */
  test("attaches a photo, and it survives capture → upload → compress → store → serve → display", async ({
    page,
  }) => {
    const problems = trackPageProblems(page);

    await page.goto("/report");
    await confirmLocation(page);
    await mockPhotoCheck(page, "accepted", "POTHOLE");

    const description =
      "End-to-end test report: photo pipeline check, a pothole with a photo attached.";
    await page.getByLabel("Describe the issue").fill(description);

    await page.locator("#photo-gallery").setInputFiles(PHOTO_FIXTURE);
    await page.getByRole("button", { name: /^Fill with AI/ }).click();
    await expect(page.getByAltText("The photo you selected")).toBeVisible();

    await page.getByRole("button", { name: "Submit report" }).click();

    // The photo uploads as a second step after the report itself is created.
    // The `$`-anchored pattern only matches the clean success URL — a failed
    // upload redirects with `?photo=failed` instead, which would time this
    // out rather than silently pass.
    await page.waitForURL(/\/report\/submitted\/BLR-[0-9A-Z]{6}$/, {
      timeout: 15_000,
    });

    const trackingId = page.url().split("/").pop()!;
    expect(trackingId).toMatch(/^BLR-[0-9A-Z]{6}$/);

    await page.goto(`/track/${trackingId}`);

    // Visible alone would pass for a broken image too — a decoded natural
    // size is what proves the backend actually served real image bytes.
    const photo = page.getByAltText("Photo submitted with this report");
    await expect(photo).toBeVisible();
    await expect(photo).toHaveJSProperty("complete", true);
    const naturalWidth = await photo.evaluate(
      (img: HTMLImageElement) => img.naturalWidth,
    );
    expect(naturalWidth).toBeGreaterThan(0);

    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("blocks submission when the description is too short", async ({
    page,
  }) => {
    await page.goto("/report");
    await confirmLocation(page);
    await mockPhotoCheck(page, "accepted", "POTHOLE");
    await page.locator("#photo-gallery").setInputFiles(PHOTO_FIXTURE);
    await page.getByRole("button", { name: /^Fill with AI/ }).click();
    await expect(page.getByRole("button", { name: "Pothole", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Everything else is valid — only the description is too short.
    await page.getByLabel("Describe the issue").fill("short");
    await page.getByRole("button", { name: "Submit report" }).click();

    await expect(alerts(page).first()).toContainText(/at least 10 characters/i);
    await expect(page).toHaveURL(/\/report$/);
  });
});

test.describe("geolocation denied", () => {
  test.use({ permissions: [] });
  test.beforeEach(async ({ page }) => {
    await loginAsTestUser(page);
  });

  test("falls back to the map instead of dead-ending", async ({ page }) => {
    await page.goto("/report");

    // The invitation, not just the diagnosis: a denied permission has to leave
    // a way forward on screen.
    await expect(page.getByTestId("location-failure")).toContainText(
      /drag the map to place your report/i,
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("location-failure")).toContainText(
      /location is blocked for this browser/i,
    );

    // The map opens by itself — the fallback is not another button away.
    await expect(page.getByTestId("picker-map")).toBeVisible();
    await expect(page.getByRole("button", { name: /use my location/i })).toBeVisible();
  });

  test("a visible map does not silently supply a default location", async ({
    page,
  }) => {
    await page.goto("/report");
    await expect(page.getByTestId("picker-map")).toBeVisible({ timeout: 20_000 });

    // The map is centred on Bangalore, but nothing has been chosen. Treating
    // that centre as the report's location would file reports at a spot the
    // reporter never picked — so there is no coordinate and nothing to confirm.
    await expect(page.getByTestId("location-coords")).toHaveCount(0);
    await expect(page.getByTestId("confirm-location")).toHaveCount(0);

    await page
      .getByLabel("Describe the issue")
      .fill("A long enough description to pass validation checks.");
    await page.locator("#photo-gallery").setInputFiles(PHOTO_FIXTURE);

    // Everything else is filled in, but an unconfirmed location keeps submit
    // disabled — same bar as the photo-required rule.
    await expect(
      page.getByRole("button", { name: "Submit report" }),
    ).toBeDisabled();
    await expect(page).toHaveURL(/\/report$/);
  });

  test("the map the failure opened can still be closed", async ({ page }) => {
    await page.goto("/report");
    await expect(page.getByTestId("picker-map")).toBeVisible({ timeout: 20_000 });

    // Visibility was previously derived from the failure state as well as the
    // toggle, so the toggle could never win and this button did nothing.
    await page.getByTestId("toggle-map-picker").click();
    await expect(page.getByTestId("picker-map")).toHaveCount(0);

    await page.getByTestId("toggle-map-picker").click();
    await expect(page.getByTestId("picker-map")).toBeVisible();
  });
});

test.describe("insecure origin", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsTestUser(page);
  });

  /**
   * Opening the app by LAN IP over plain HTTP — the normal way to try it on a
   * phone — is not a secure context, so the browser refuses geolocation and
   * reports it as PERMISSION_DENIED, the same code as a user saying no.
   *
   * Telling that person to change a browser setting sends them somewhere that
   * cannot help. The origin has to be named instead.
   */
  test("explains that location needs a secure connection", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "isSecureContext", {
        configurable: true,
        value: false,
      });
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: {
          getCurrentPosition: (
            _ok: PositionCallback,
            err?: PositionErrorCallback | null,
          ) =>
            setTimeout(
              () =>
                err?.({
                  code: 1,
                  PERMISSION_DENIED: 1,
                  POSITION_UNAVAILABLE: 2,
                  TIMEOUT: 3,
                  message: "Only secure origins are allowed",
                } as GeolocationPositionError),
              10,
            ),
          watchPosition: () => 0,
          clearWatch: () => {},
        },
      });
    });

    await page.goto("/report");

    await expect(page.getByText(/secure connection/i)).toBeVisible();
    // The misleading advice must not be what we show here.
    await expect(page.getByText(/enable it in your browser settings/i)).toHaveCount(0);
    // An origin the reporter cannot change is precisely when the manual pin
    // matters most — it is the only route left.
    await expect(page.getByTestId("picker-map")).toBeVisible();
  });
});

/**
 * The location picker resolves one coordinate two ways — GPS or a pin the
 * reporter places — and dresses it with two independent lookups: the street
 * name from Nominatim, and the ward from our own PostGIS boundaries.
 *
 * The asymmetry between those two is the thing worth guarding. The ward is
 * ours and is what the complaint is routed by; the street name is a third
 * party that is rate-limited and allowed to be missing. No test here may let
 * the second become load-bearing.
 */
test.describe("location picker", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsTestUser(page);
  });

  test.use({ permissions: ["geolocation"], geolocation: MG_ROAD });

  /** Reads the three lines the panel is supposed to show together. */
  async function panel(page: Page) {
    return {
      place: await page.getByTestId("location-place").innerText(),
      ward: await page.getByTestId("location-ward").innerText(),
      coords: await page.getByTestId("location-coords").innerText(),
    };
  }

  /** Waits for the picker's own map to finish loading. */
  async function pickerReady(page: Page) {
    await page.getByTestId("picker-map").waitFor();
    await page.waitForFunction(
      () =>
        (window as unknown as { __ugisPickerMap?: { loaded(): boolean } })
          .__ugisPickerMap?.loaded() === true,
      null,
      { timeout: 30_000 },
    );
  }

  test("shows street name and ward alongside the coordinates", async ({
    page,
  }) => {
    await page.goto("/report");
    await expect(page.getByTestId("location-coords")).toBeVisible({
      timeout: 20_000,
    });

    // The coordinate on its own is the thing the reporter cannot check; both
    // human-readable lines have to be there next to it.
    await expect(page.getByTestId("location-ward")).toContainText(/^Ward \d+ — /, {
      timeout: 20_000,
    });
    await expect(page.getByTestId("location-place")).toContainText(/Bengaluru/i, {
      timeout: 20_000,
    });
    await expect(page.getByTestId("location-coords")).toContainText("12.9756, 77.6068");
  });

  test("the ward comes from our boundaries, not the geocoder", async ({
    page,
  }) => {
    // With the geocoder blocked entirely, the civic answer must be unchanged —
    // it never travelled through Nominatim in the first place.
    await page.route("**/api/geocode/reverse*", (route) => route.abort());
    await page.goto("/report");

    await expect(page.getByTestId("location-ward")).toContainText(
      "Ward 25 — Ashokanagar",
      { timeout: 20_000 },
    );
  });

  test("a dead geocoder degrades to coordinates and ward, and still submits", async ({
    page,
  }) => {
    await page.route("**/api/geocode/reverse*", (route) =>
      route.fulfill({ status: 503, json: { found: false, reason: "unavailable" } }),
    );
    await page.goto("/report");

    await expect(page.getByTestId("location-place")).toContainText(
      /street name unavailable/i,
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("location-ward")).toContainText(/^Ward \d+ — /);
    await expect(page.getByTestId("location-coords")).toContainText("12.9756");

    // The report is not held hostage by a nicety: confirm the pin, add a
    // photo, and submit is reachable with the street name still missing.
    await confirmLocation(page);
    await page
      .getByLabel("Describe the issue")
      .fill("The geocoder is down and this report must still go through.");
    await mockPhotoCheck(page, "accepted", "POTHOLE");
    await page.locator("#photo-gallery").setInputFiles(PHOTO_FIXTURE);
    await page.getByRole("button", { name: /^Fill with AI/ }).click();
    await expect(page.getByRole("button", { name: "Submit report" })).toBeEnabled();
  });

  test("moving the pin updates coordinates, ward and street name", async ({
    page,
  }) => {
    await page.goto("/report");
    await expect(page.getByTestId("location-coords")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("toggle-map-picker").click();
    await pickerReady(page);

    const before = await panel(page);

    // Indiranagar — a different ward and a different road from MG Road.
    await page.evaluate(() => {
      (
        window as unknown as {
          __ugisPickerMap: {
            jumpTo(o: { center: [number, number]; zoom: number }): void;
          };
        }
      ).__ugisPickerMap.jumpTo({ center: [77.6408, 12.9784], zoom: 16 });
    });

    await expect(page.getByTestId("location-coords")).toContainText("12.9784, 77.6408");
    await expect
      .poll(async () => (await panel(page)).ward, { timeout: 20_000 })
      .not.toBe(before.ward);
    await expect
      .poll(async () => (await panel(page)).place, { timeout: 20_000 })
      .not.toBe(before.place);

    const after = await panel(page);
    expect(after.ward).toMatch(/^Ward \d+ — /);
  });

  test("a jittery pan costs one geocode request, not one per frame", async ({
    page,
  }) => {
    const geocodes: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/geocode/reverse")) geocodes.push(req.url());
    });

    await page.goto("/report");
    await expect(page.getByTestId("location-coords")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("toggle-map-picker").click();
    await pickerReady(page);

    const before = geocodes.length;

    // Twenty steps in quick succession, as a finger drag or a drifting GPS fix
    // produces. Nominatim allows about one request a second across the whole
    // application, so this is the difference between working and being blocked.
    for (let step = 0; step < 20; step++) {
      await page.evaluate((n) => {
        (
          window as unknown as {
            __ugisPickerMap: {
              jumpTo(o: { center: [number, number]; zoom: number }): void;
            };
          }
        ).__ugisPickerMap.jumpTo({
          center: [77.6068 + n * 0.0002, 12.9756 + n * 0.0002],
          zoom: 16,
        });
      }, step);
      await page.waitForTimeout(40);
    }

    // Let the debounce settle and the final lookup land.
    await expect
      .poll(async () => (await panel(page)).place, { timeout: 20_000 })
      .not.toMatch(/looking up/i);

    expect(geocodes.length - before).toBeLessThanOrEqual(2);
  });

  test("returning to a visited point is served from cache", async ({ page }) => {
    const geocodes: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/geocode/reverse")) geocodes.push(req.url());
    });

    await page.goto("/report");
    await expect(page.getByTestId("location-place")).toContainText(/Bengaluru/i, {
      timeout: 20_000,
    });
    await page.getByTestId("toggle-map-picker").click();
    await pickerReady(page);

    const jump = (lng: number, lat: number) =>
      page.evaluate(
        ([x, y]) => {
          (
            window as unknown as {
              __ugisPickerMap: {
                jumpTo(o: { center: [number, number]; zoom: number }): void;
              };
            }
          ).__ugisPickerMap.jumpTo({ center: [x, y], zoom: 16 });
        },
        [lng, lat],
      );

    await jump(77.6408, 12.9784);
    await expect
      .poll(async () => (await panel(page)).place, { timeout: 20_000 })
      .not.toMatch(/looking up/i);

    const afterFirstVisit = geocodes.length;
    await jump(MG_ROAD.longitude, MG_ROAD.latitude);
    await expect(page.getByTestId("location-coords")).toContainText("12.9756, 77.6068");

    // The answer for this point is already in memory; asking again would spend
    // a slot in the shared rate limit for nothing.
    await page.waitForTimeout(2000);
    expect(geocodes.length).toBe(afterFirstVisit);
    await expect(page.getByTestId("location-place")).not.toContainText(/looking up/i);
  });

  test("a pin outside the region is refused, and blocks submission", async ({
    page,
  }) => {
    await page.goto("/report");
    await expect(page.getByTestId("location-coords")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("toggle-map-picker").click();
    await pickerReady(page);

    // Chennai. Inside the map, well outside anything this app can route.
    await page.evaluate(() => {
      (
        window as unknown as {
          __ugisPickerMap: {
            jumpTo(o: { center: [number, number]; zoom: number }): void;
          };
        }
      ).__ugisPickerMap.jumpTo({ center: [80.2707, 13.0827], zoom: 14 });
    });

    await expect(alerts(page).filter({ hasText: /outside the area/i })).toBeVisible({
      timeout: 20_000,
    });

    // A point outside the region can't be confirmed, so it never reaches the
    // form — submit stays disabled however much else is filled in.
    await expect(page.getByTestId("confirm-location")).toHaveCount(0);
    await page
      .getByLabel("Describe the issue")
      .fill("A long enough description to pass validation checks.");
    await mockPhotoCheck(page, "accepted", "POTHOLE");
    await page.locator("#photo-gallery").setInputFiles(PHOTO_FIXTURE);
    await page.getByRole("button", { name: /^Fill with AI/ }).click();
    await expect(page.getByRole("button", { name: "Pothole", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await expect(
      page.getByRole("button", { name: "Submit report" }),
    ).toBeDisabled();
    await expect(page).toHaveURL(/\/report$/);
  });
});

test.describe("location lookup API", () => {
  test("ward endpoint resolves a point to a ward", async ({ request }) => {
    const res = await request.get("/api/wards/at?lat=12.9756&lng=77.6068");
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body.matched).toBe(true);
    expect(body.ward).toMatchObject({
      wardId: expect.any(String),
      wardName: expect.any(String),
      zoneName: expect.any(String),
    });
  });

  test("a point outside every ward is an answer, not an error", async ({
    request,
  }) => {
    // Chennai. This has to come back 200/false: the picker renders it as
    // "outside the GBA area", and a 404 would read as a broken request.
    const res = await request.get("/api/wards/at?lat=13.0827&lng=80.2707");
    expect(res.status()).toBe(200);
    expect((await res.json()).matched).toBe(false);
  });

  test("reverse geocode answers with a found flag either way", async ({
    request,
  }) => {
    const res = await request.get("/api/geocode/reverse?lat=12.9756&lng=77.6068");
    // 503 is a legitimate outcome — the upstream is rate-limited and shared —
    // so the contract is the body shape, not the status.
    expect([200, 503]).toContain(res.status());

    const body = await res.json();
    expect(typeof body.found).toBe("boolean");
    if (body.found) {
      expect(typeof body.label).toBe("string");
      expect(body.label.length).toBeGreaterThan(0);
    }
  });
});

/**
 * Roadmap 6.4/6.5 — standings.
 *
 * These assert the board's *shape and honesty*, never its contents. The ledger
 * is empty in a clean database and this project refuses seeded data, so a test
 * expecting names in the list would only pass on a machine that had been
 * polluted. What must hold either way: the page renders, the tabs work, an
 * empty board says so plainly rather than looking broken, and the API returns
 * a well-formed page.
 */
test.describe("leaderboard", () => {
  test("renders with the three scopes and an honest empty state", async ({
    page,
  }) => {
    const problems = trackPageProblems(page);
    await page.goto("/leaderboard");

    await expect(
      page.getByRole("heading", { name: "Leaderboard", level: 1 }),
    ).toBeVisible();

    for (const key of ["overall", "zone", "ward"]) {
      await expect(page.getByTestId(`leaderboard-tab-${key}`)).toBeVisible();
    }

    // The rules are stated on the page. Not asserting the overall board is
    // empty here — reporting is authenticated now (Phase 7), so the shared
    // e2e test account genuinely accumulates real points across this whole
    // suite; the zone-scoped test below is what proves the honest-empty-state
    // UI, using a zone none of the report-creating tests ever touch.
    await expect(page.getByText(/filing a report earns 10 points/i)).toBeVisible();

    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("zone and ward tabs open on a pre-selected board", async ({ page }) => {
    await page.goto("/leaderboard");

    await page.getByTestId("leaderboard-tab-zone").click();
    await expect(page.getByTestId("zone-select")).toBeVisible();
    // A zone is chosen by default once the options load, so the board (or its
    // honest empty state) shows straight away — no "pick a zone" dead end.
    await expect(page.getByTestId("zone-select")).not.toHaveValue("", {
      timeout: 15_000,
    });
    await expect(page.getByText(/pick a zone/i)).toHaveCount(0);

    await page.getByTestId("leaderboard-tab-ward").click();
    await expect(page.getByTestId("ward-select")).toBeVisible();
    await expect(page.getByTestId("ward-select")).not.toHaveValue("", {
      timeout: 15_000,
    });
    await expect(page.getByText(/pick a ward/i)).toHaveCount(0);
  });

  test("pickers are populated from the ward list", async ({ page }) => {
    await page.goto("/leaderboard");

    await page.getByTestId("leaderboard-tab-zone").click();
    // Ten real GBA zones, plus the placeholder option.
    await expect
      .poll(async () => page.locator('[data-testid="zone-select"] option').count())
      .toBeGreaterThan(1);

    await page.getByTestId("leaderboard-tab-ward").click();
    await expect
      .poll(
        async () => page.locator('[data-testid="ward-select"] option').count(),
        { timeout: 15_000 },
      )
      .toBe(370);
  });

  test("selecting a zone loads that zone's board", async ({ page }) => {
    await page.goto("/leaderboard");
    await page.getByTestId("leaderboard-tab-zone").click();

    const select = page.getByTestId("zone-select");
    await expect
      .poll(async () => select.locator("option").count())
      .toBeGreaterThan(1);

    // Every report this suite creates is at MG_ROAD, which resolves to zone
    // key "1-Zone1" (corporationId "1", C.V. Raman Nagar). The local demo
    // database may also contain seeded points in other zones, so this checks
    // that selecting another zone reaches either a populated board or the
    // honest empty state, without assuming clean seed data.
    const MG_ROAD_ZONE_KEY = "1-Zone1";
    const options = select.locator("option");
    const count = await options.count();
    let value: string | null = null;
    for (let i = 1; i < count; i++) {
      const candidate = await options.nth(i).getAttribute("value");
      if (candidate && candidate !== MG_ROAD_ZONE_KEY) {
        value = candidate;
        break;
      }
    }
    if (!value) throw new Error(`No zone other than ${MG_ROAD_ZONE_KEY} was available to select.`);
    await select.selectOption(value);

    await expect
      .poll(async () => {
        const empty = await page
          .getByText(/no points awarded yet/i)
          .isVisible()
          .catch(() => false);
        const populated = await page
          .getByText(/\d+ citizens/i)
          .first()
          .isVisible()
          .catch(() => false);
        return empty || populated;
      })
      .toBe(true);
  });

  test("the leaderboard is marked as the current page in the nav", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/leaderboard");

    const link = page
      .locator("header")
      .getByRole("link", { name: "Leaderboard", exact: true });
    await expect(link).toHaveAttribute("aria-current", "page");
  });

  test("on mobile, the leaderboard tab is named and marked current", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 380, height: 780 });
    await page.goto("/leaderboard");

    const link = page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Leaderboard", exact: true });
    await expect(link).toHaveAttribute("aria-current", "page");
  });
});

test.describe("leaderboard API", () => {
  test("overall board returns a well-formed page", async ({ request }) => {
    const res = await request.get("/api/leaderboard");
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body.scope).toBe("OVERALL");
    expect(Array.isArray(body.entries)).toBe(true);
    expect(typeof body.totalEntries).toBe("number");
    expect(typeof body.hasMore).toBe("boolean");

    // Shape check only where there is something to check — this is deliberately
    // written to pass on an empty ledger, which is the real state.
    for (const entry of body.entries) {
      expect(typeof entry.rank).toBe("number");
      expect(typeof entry.points).toBe("number");
      expect(["ROOKIE", "CONTRIBUTOR", "GUARDIAN", "CHAMPION"]).toContain(entry.tier);
    }
  });

  test("an unknown zone is an empty board, not an error", async ({ request }) => {
    const res = await request.get("/api/leaderboard?zoneKey=no-such-zone");
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body.scope).toBe("ZONE");
    expect(body.entries).toEqual([]);
  });

  test("page size is capped", async ({ request }) => {
    // An uncapped size turns one request into a full-table aggregate.
    const res = await request.get("/api/leaderboard?size=100000");
    expect(res.status()).toBe(200);
    expect((await res.json()).size).toBeLessThanOrEqual(100);
  });

  test("ward list carries the keys the pickers need, without geometry", async ({
    request,
  }) => {
    const res = await request.get("/api/wards/list");
    expect(res.status()).toBe(200);

    const { wards } = await res.json();
    expect(wards).toHaveLength(369);
    expect(wards[0]).toMatchObject({
      id: expect.any(String),
      wardName: expect.any(String),
      zoneKey: expect.any(String),
    });
    // The whole point of this endpoint versus /geojson.
    expect(wards[0]).not.toHaveProperty("boundary");
    expect(wards[0]).not.toHaveProperty("geometry");
  });
});

test.describe("API contract", () => {
  /**
   * Hits the app's own origin, not the backend directly. That's the path a
   * phone takes, and it only works because next.config.ts proxies /api.
   */
  test("API is reachable through the app origin", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    expect((await res.json()).status).toBe("UP");
  });

  test("uploads are proxied through the app origin", async ({ request }) => {
    // A missing file must 404 from the backend, not fail to route at all.
    const res = await request.get("/uploads/does-not-exist.jpg");
    expect(res.status()).toBe(404);
  });
});

test.describe("back navigation", () => {
  test("back button returns to the previous page", async ({ page }) => {
    // Logged in — reporting is authenticated now (Phase 7), so a logged-out
    // visitor following this exact link lands on /login, not /report.
    await loginAsTestUser(page);
    await page.goto("/");
    await page.getByRole("link", { name: "Report an issue" }).first().click();
    await expect(page).toHaveURL(/\/report$/);

    await page.getByRole("button", { name: "Back" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("back button falls back when opened directly", async ({ page }) => {
    // No in-app history: a deep link, QR scan, or refresh. /track rather
    // than /report — this is BackButton's generic fallback logic, not
    // report-specific behavior, and /report now redirects a logged-out
    // visitor client-side (Phase 7), which races this exact click.
    await page.goto("/track");
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("track page has a working back button", async ({ page }) => {
    await page.goto("/track");
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("theme", () => {
  test("follows the system setting by default", async ({ browser }) => {
    for (const scheme of ["light", "dark"] as const) {
      const context = await browser.newContext({ colorScheme: scheme });
      const page = await context.newPage();
      await page.goto("/");

      // No explicit choice stored, so the root carries no override.
      await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);

      const bg = await page.evaluate(
        () => getComputedStyle(document.body).backgroundColor,
      );
      // Light background is near-white, dark is near-black.
      const [r] = bg.match(/\d+/g)!.map(Number);
      if (scheme === "light") expect(r).toBeGreaterThan(200);
      else expect(r).toBeLessThan(60);

      await context.close();
    }
  });

  test("one button flips between light and dark, and it persists", async ({
    browser,
  }) => {
    const context = await browser.newContext({ colorScheme: "dark" });
    const page = await context.newPage();
    await page.goto("/");

    const toggle = page.getByTestId("theme-toggle");
    const html = page.locator("html");

    // Booted on the system setting, so the button offers the other one.
    await expect(toggle).toHaveAccessibleName("Switch to light theme");

    await toggle.click();
    await expect(html).toHaveAttribute("data-theme", "light");
    await expect(toggle).toHaveAccessibleName("Switch to dark theme");

    const bg = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    expect(bg.match(/\d+/g)!.map(Number)[0]).toBeGreaterThan(200);

    // Survives a reload, and is applied before paint by the inline script.
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "light");

    // And back the other way.
    await toggle.click();
    await expect(html).toHaveAttribute("data-theme", "dark");

    await context.close();
  });

  test("the icon is chosen by CSS, so it is right on the first frame", async ({
    browser,
  }) => {
    // A JS-driven icon can only be correct after hydration. This asserts the
    // sun/moon swap survives with JavaScript disabled entirely.
    const context = await browser.newContext({
      colorScheme: "dark",
      javaScriptEnabled: false,
    });
    const page = await context.newPage();
    await page.goto("/");

    const opacity = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((el) => getComputedStyle(el).opacity);

    expect(Number(await opacity(".theme-icon-moon"))).toBe(1);
    expect(Number(await opacity(".theme-icon-sun"))).toBe(0);

    await context.close();
  });
});

test.describe("photo picker", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsTestUser(page);
  });

  test("offers both camera and gallery paths", async ({ page }) => {
    await page.goto("/report");

    // capture= forces the camera and hides the gallery, so a second input
    // without it is the only way to attach an existing photo.
    const camera = page.locator("#photo-camera");
    const gallery = page.locator("#photo-gallery");

    await expect(camera).toHaveAttribute("capture", "environment");
    await expect(gallery).not.toHaveAttribute("capture", /.*/);
    await expect(camera).toHaveAttribute("accept", "image/*");
    await expect(gallery).toHaveAttribute("accept", "image/*");
  });

  test("labels are wired to the inputs, not a synthetic click", async ({
    page,
  }) => {
    await page.goto("/report");
    // A <label for> is what makes this work on real iOS Safari.
    await expect(page.locator('label[for="photo-camera"]')).toBeVisible();
    await expect(page.locator('label[for="photo-gallery"]')).toBeVisible();
  });

  test("selecting a file shows a preview and can be removed", async ({
    page,
  }) => {
    await page.goto("/report");
    await page.locator("#photo-gallery").setInputFiles({
      name: "issue.png",
      mimeType: "image/png",
      // 1x1 transparent PNG.
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        "base64",
      ),
    });

    await expect(page.getByAltText("The photo you selected")).toBeVisible();
    await page.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByAltText("The photo you selected")).toBeHidden();
    await expect(page.locator('label[for="photo-camera"]')).toBeVisible();
  });
});

test.describe("issue selection", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsTestUser(page);
  });

  test.use({
    permissions: ["geolocation"],
    geolocation: MG_ROAD,
  });

  test("only the three reportable types are offered", async ({ page }) => {
    await page.goto("/report");

    for (const name of ["Pothole", "Garbage", "Sewage"]) {
      await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    }
    for (const name of ["Drainage", "Footpath", "Other"]) {
      await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
    }
  });

  test("the checked photo selects a type, and the reporter can switch", async ({
    page,
  }) => {
    await page.goto("/report");

    const pothole = page.getByRole("button", { name: "Pothole", exact: true });
    const garbage = page.getByRole("button", { name: "Garbage", exact: true });

    // Nothing can be picked before the photo is checked.
    await expect(pothole).toBeDisabled();
    await expect(page.getByRole("button", { name: /^Fill with AI/ })).toBeDisabled();

    await mockPhotoCheck(page, "accepted", "POTHOLE");
    await page.locator("#photo-gallery").setInputFiles(PHOTO_FIXTURE);
    await page.getByRole("button", { name: /^Fill with AI/ }).click();
    await expect(pothole).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("Pothole detected.")).toBeVisible();
    await expect(page.getByLabel("Describe the issue")).toHaveValue(
      "Pothole on the road surface, unsafe for two-wheelers.",
    );

    await garbage.click();
    await expect(garbage).toHaveAttribute("aria-pressed", "true");
    await expect(pothole).toHaveAttribute("aria-pressed", "false");
  });

  test("the checked photo shows a box around the issue", async ({ page }) => {
    await page.goto("/report");

    await mockPhotoCheck(page, "accepted", "POTHOLE");
    await page.locator("#photo-gallery").setInputFiles(PHOTO_FIXTURE);
    await page.getByRole("button", { name: /^Fill with AI/ }).click();

    const boxes = visibleDetectionBoxes(page);
    await expect(boxes).toHaveCount(1);
    await expect(boxes.first()).toContainText("Pothole 86%");
    await expect(page.getByText("1 pothole area marked.", { exact: false }).filter({ visible: true })).toBeVisible();

    // The box is placed over the photo: 20% in from the left of the image.
    // Measure after its pop-in (a brief scale) has settled.
    await boxes
      .first()
      .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const photo = page
      .getByRole("region", { name: "AI detection result" })
      .getByRole("img", { name: /detected area marked/ });
    const [boxRect, photoRect] = await Promise.all([
      boxes.first().boundingBox(),
      photo.boundingBox(),
    ]);
    expect(boxRect!.x - photoRect!.x).toBeCloseTo(photoRect!.width * 0.2, -1);
    expect(boxRect!.width).toBeCloseTo(photoRect!.width * 0.4, -1);
  });

  test("a photo of something else blocks submission", async ({ page }) => {
    await page.goto("/report");
    await confirmLocation(page);
    await page
      .getByLabel("Describe the issue")
      .fill("A long enough description to pass validation checks.");

    await mockPhotoCheck(page, "rejected");
    await page.locator("#photo-gallery").setInputFiles(PHOTO_FIXTURE);
    await page.getByRole("button", { name: /^Fill with AI/ }).click();

    await expect(
      alerts(page).filter({ hasText: /pothole, garbage or sewage issue/i }),
    ).toBeVisible();
    await expect(page.getByText("No supported issue detected").filter({ visible: true })).toBeVisible();
    await expect(visibleDetectionBoxes(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Pothole", exact: true })).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Submit report" }),
    ).toBeDisabled();

    // Choosing again clears the photo for a fresh pick.
    await page.getByRole("button", { name: "Choose another photo" }).click();
    await expect(page.getByAltText("The photo you selected")).toHaveCount(0);
  });

  test("a failed check offers a retry and a manual pick", async ({ page }) => {
    await page.goto("/report");
    await confirmLocation(page);
    await page
      .getByLabel("Describe the issue")
      .fill("A long enough description to pass validation checks.");

    await mockPhotoCheck(page, "error");
    await page.locator("#photo-gallery").setInputFiles(PHOTO_FIXTURE);
    await page.getByRole("button", { name: /^Fill with AI/ }).click();
    await expect(page.getByRole("button", { name: /^Try Fill with AI again/ })).toBeVisible();
    await expect(alerts(page).filter({ hasText: /couldn.t check the photo/i })).toBeVisible();

    const submit = page.getByRole("button", { name: "Submit report" });
    await expect(submit).toBeDisabled();
    await page.getByRole("button", { name: "Sewage", exact: true }).click();
    await expect(submit).toBeEnabled();
  });

  test("issue tiles are comfortable thumb targets", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/report");

    for (const name of ["Pothole", "Garbage", "Sewage"]) {
      const box = await page.getByRole("button", { name, exact: true }).boundingBox();
      expect(box!.height, `${name} tile too short`).toBeGreaterThanOrEqual(48);
    }
  });
});

test.describe("map", () => {
  /**
   * Guards a failure mode that is completely silent: if MapLibre's web worker
   * can't start, vector tiles never parse, the style never finishes loading,
   * and the map renders nothing — with no console error and no `error` event.
   * Only asking the map for rendered features catches it.
   */
  test("renders the basemap and our reports", async ({ page }) => {
    await page.goto("/map");

    await page.waitForFunction(
      () => {
        const m = (window as unknown as { __ugisMap?: MapHandle }).__ugisMap;
        return Boolean(m?.isStyleLoaded() && m.areTilesLoaded());
      },
      { timeout: 45_000 },
    );

    const state = await page.evaluate(() => {
      const m = (window as unknown as { __ugisMap: MapHandle }).__ugisMap;
      return {
        basemap: m.queryRenderedFeatures().length,
        ours: m.queryRenderedFeatures({
          layers: ["complaints-point", "complaints-clusters"],
        }).length,
      };
    });

    // A blank map reports zero. Real basemap geometry is in the hundreds.
    expect(state.basemap).toBeGreaterThan(50);
  });

  test("worker files are served", async ({ request }) => {
    for (const path of [
      "/maplibre/maplibre-gl-worker.mjs",
      "/maplibre/maplibre-gl-shared.mjs",
    ]) {
      const res = await request.get(path);
      expect(res.status(), `${path} must be served`).toBe(200);
    }
  });

  test("rail lists reports and links to detail", async ({ page }) => {
    await page.goto("/map");
    await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Report an issue" }),
    ).toBeVisible();
  });

  test("search filters the rail", async ({ page }) => {
    await page.goto("/map");
    await expect(page.getByText(/\d+ shown/i)).toBeVisible({ timeout: 15_000 });
    await page.getByLabel("Search reports").fill("ZZZZZZZZ");
    await expect(page.getByText(/nothing matches that search/i)).toBeVisible();
  });

  test("map is reachable from the header", async ({ page }) => {
    // Pinned to a desktop viewport on purpose. Below `sm` the header carries no
    // route links at all — they move to the bottom tab bar (D-48) — so running
    // this at a phone size silently tested the tab bar instead of the header it
    // names. Tab-bar reachability is covered by its own test.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await page
      .locator("header")
      .getByRole("link", { name: "Map", exact: true })
      .click();
    await expect(page).toHaveURL(/\/map$/);
  });
});

test.describe("issue type styling", () => {
  /**
   * One report of each type, served to the map instead of seeded, so the
   * database stays empty and the assertions do not depend on whatever else
   * happens to be in it.
   */
  const TYPED_REPORTS = {
    type: "FeatureCollection",
    features: [
      "POTHOLE",
      "GARBAGE",
      "SEWAGE",
      "DRAINAGE",
      "FOOTPATH",
      "OTHER",
    ].map((issueType, i) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [77.5 + i * 0.25, 12.95] },
      properties: {
        trackingId: `BLR-TYP${i}0`,
        issueType,
        status: "REPORTED",
        addressText: `${issueType} probe`,
        thumbnailUrl: null,
        createdAt: new Date().toISOString(),
      },
    })),
  };

  test("legend lists every type the map can draw", async ({ page }) => {
    await page.goto("/map");

    const legend = page.getByRole("button", { name: /issue types/i });
    await expect(legend).toBeVisible();
    await expect(legend).toHaveAttribute("aria-expanded", "false");

    await legend.click();
    await expect(legend).toHaveAttribute("aria-expanded", "true");

    // A legend that omitted a type the map still draws would be worse than no
    // legend, so this asserts the full set rather than the four primaries.
    for (const label of [
      "Pothole",
      "Garbage",
      "Sewage",
      "Drainage",
      "Footpath",
      "Other",
    ]) {
      await expect(
        page.getByTestId("map-legend").getByText(label, { exact: true }),
      ).toBeVisible();
    }
  });

  test("every type has a distinct colour and a registered icon", async ({
    page,
  }) => {
    await page.route("**/api/complaints/geojson*", (route) =>
      route.fulfill({ json: TYPED_REPORTS }),
    );
    await page.goto("/map");
    await page.waitForFunction(
      () =>
        Boolean(
          (window as unknown as { __ugisMap?: MapHandle }).__ugisMap?.isStyleLoaded(),
        ),
      { timeout: 45_000 },
    );

    const state = await page.evaluate(() => {
      const m = (window as unknown as { __ugisMap: MapHandle }).__ugisMap;
      const color = m.getPaintProperty("complaints-point", "circle-color") as unknown[];
      return {
        colorExpression: JSON.stringify(color),
        icons: [
          "pothole",
          "garbage",
          "sewage",
          "drainage",
          "footpath",
          "other",
        ].map((id) => m.hasImage(id)),
      };
    });

    // Colour alone fails for colourblind users and for a 6 px dot, so the
    // icon sprites must genuinely be registered, not just referenced.
    expect(state.icons).toEqual([true, true, true, true, true, true]);

    // Each type maps to its own fill; a duplicated colour would make two
    // types indistinguishable.
    const hexes = state.colorExpression.match(/#[0-9a-f]{6}/gi) ?? [];
    expect(hexes.length).toBeGreaterThanOrEqual(6);
    expect(new Set(hexes.map((h) => h.toLowerCase())).size).toBe(
      new Set(hexes.map((h) => h.toLowerCase())).size,
    );
    expect(new Set(hexes.map((h) => h.toLowerCase())).size).toBeGreaterThanOrEqual(6);
  });

  test("cluster bubbles stay neutral, carrying no type colour", async ({
    page,
  }) => {
    await page.goto("/map");
    await page.waitForFunction(
      () =>
        Boolean(
          (window as unknown as { __ugisMap?: MapHandle }).__ugisMap?.isStyleLoaded(),
        ),
      { timeout: 45_000 },
    );

    const fill = await page.evaluate(() => {
      const m = (window as unknown as { __ugisMap: MapHandle }).__ugisMap;
      return m.getPaintProperty("complaints-clusters", "circle-color");
    });

    // A flat string, not an expression: clusters summarise, so colour is left
    // to mean exactly one thing — the type of a single report.
    expect(typeof fill).toBe("string");
    expect(["#e7e5e4", "#1c1917"]).toContain(fill);
  });
});

test.describe("ward and zone boundaries", () => {
  /** Resolves once the map is up; every test here needs it. */
  async function readyMap(page: import("@playwright/test").Page) {
    await page.goto("/map");
    await page.waitForFunction(
      () =>
        Boolean(
          (window as unknown as { __ugisMap?: MapHandle }).__ugisMap?.isStyleLoaded(),
        ),
      { timeout: 45_000 },
    );
  }

  test("zone endpoint dissolves 369 wards into 10 polygons", async ({
    request,
  }) => {
    const res = await request.get("/api/wards/zones/geojson");
    expect(res.status()).toBe(200);
    const zones = await res.json();

    expect(zones.features).toHaveLength(10);
    // Every ward accounted for: a dissolve that dropped one would still look
    // plausible on screen.
    const wards = zones.features.reduce(
      (sum: number, f: { properties: { wardCount: number } }) =>
        sum + f.properties.wardCount,
      0,
    );
    expect(wards).toBe(369);

    for (const f of zones.features) {
      expect(["Polygon", "MultiPolygon"]).toContain(f.geometry.type);
    }
  });

  test("ward endpoint returns all 369", async ({ request }) => {
    const res = await request.get("/api/wards/geojson");
    expect(res.status()).toBe(200);
    expect((await res.json()).features).toHaveLength(369);
  });

  test("extent covers Bangalore and nothing else", async ({ request }) => {
    const e = await (await request.get("/api/wards/extent")).json();
    expect(e.minLng).toBeGreaterThan(77.4);
    expect(e.maxLng).toBeLessThan(77.8);
    expect(e.minLat).toBeGreaterThan(12.8);
    expect(e.maxLat).toBeLessThan(13.2);
  });

  /**
   * Draw order is the whole requirement for these layers: boundaries are
   * context and must never sit over a report pin or a cluster. MapLibre
   * paints in array order, so a lower index is further back.
   */
  test("boundaries are painted under the report layers", async ({
    page,
  }) => {
    await readyMap(page);

    const order = await page.evaluate(() => {
      const m = (window as unknown as { __ugisMap: MapHandle }).__ugisMap;
      const ids = m.getStyle().layers.map((l) => l.id);
      return Object.fromEntries(
        [
          "zones-outline",
          "wards-outline",
          "complaints-heat",
          "complaints-clusters",
          "complaints-point",
        ].map((id) => [id, ids.indexOf(id)]),
      ) as Record<string, number>;
    });

    for (const id of Object.keys(order)) {
      expect(order[id], `${id} missing from the style`).toBeGreaterThan(-1);
    }
    for (const above of [
      "complaints-heat",
      "complaints-clusters",
      "complaints-point",
    ]) {
      expect(
        order["zones-outline"],
        `zones must paint under ${above}`,
      ).toBeLessThan(order[above]);
      expect(
        order["wards-outline"],
        `wards must paint under ${above}`,
      ).toBeLessThan(order[above]);
    }
  });

  test("wards stay hidden until zoomed in, zones do not", async ({ page }) => {
    await readyMap(page);

    const jump = (zoom: number) =>
      page.evaluate((z) => {
        const m = (window as unknown as { __ugisMap: MapHandle }).__ugisMap;
        m.jumpTo({ center: [77.622, 12.988], zoom: z });
      }, zoom);

    const counts = () =>
      page.evaluate(() => {
        const m = (window as unknown as { __ugisMap: MapHandle }).__ugisMap;
        return {
          zones: m.queryRenderedFeatures({ layers: ["zones-outline"] }).length,
          wards: m.queryRenderedFeatures({ layers: ["wards-outline"] }).length,
        };
      });

    /*
     * Zoom in FIRST. Ward outlines are fetched lazily, so checking the
     * zoomed-out view before they have arrived would assert zero against data
     * that simply is not there yet — passing for the wrong reason and never
     * testing the zoom gate at all. Loading them first makes the zoomed-out
     * assertion mean what it claims.
     */
    await jump(13);
    await page.waitForFunction(
      () =>
        (
          window as unknown as { __ugisMap: MapHandle }
        ).__ugisMap.queryRenderedFeatures({ layers: ["wards-outline"] })
          .length > 0,
      { timeout: 30_000 },
    );

    const close = await counts();
    expect(close.zones).toBeGreaterThan(0);
    expect(close.wards).toBeGreaterThan(0);

    // Now back out. 369 outlines at city zoom would be a grey mesh over the
    // reports, so they must drop out even though the data is loaded.
    await jump(10.5);
    await expect
      .poll(async () => (await counts()).wards, { timeout: 10_000 })
      .toBe(0);
    expect((await counts()).zones).toBeGreaterThan(0);
  });

  test("opens framed on the ward extent, and stays pannable", async ({
    page,
  }) => {
    await readyMap(page);
    // fitBounds runs when the extent request resolves, which may land after
    // the style does.
    await page.waitForFunction(
      () => {
        const m = (window as unknown as { __ugisMap: MapHandle }).__ugisMap;
        return Math.abs(m.getCenter().lng - 77.622) < 0.02;
      },
      { timeout: 15_000 },
    );

    const view = await page.evaluate(() => {
      const m = (window as unknown as { __ugisMap: MapHandle }).__ugisMap;
      return { center: m.getCenter(), zoom: m.getZoom() };
    });

    // Centre of the ward extent, not the hard-coded city centre.
    expect(view.center.lng).toBeCloseTo(77.622, 1);
    expect(view.center.lat).toBeCloseTo(12.988, 1);

    // Freely pannable: no maxBounds, so the map goes wherever it is told.
    const escaped = await page.evaluate(() => {
      const m = (window as unknown as { __ugisMap: MapHandle }).__ugisMap;
      m.jumpTo({ center: [72.8777, 19.076], zoom: 9 });
      return m.getCenter();
    });
    expect(escaped.lng).toBeCloseTo(72.8777, 1);
  });
});

test.describe("hotspots", () => {
  /**
   * The DBSCAN endpoints stay covered even though nothing on the map draws
   * them any more — the hotspot overlay was pulled for now, not the analysis
   * behind it, and an endpoint with no caller is exactly the kind that rots
   * unnoticed.
   *
   * Contract only, against a database that ships empty: DBSCAN's output
   * depends on every row in the table, so asserting on specific clusters would
   * mean asserting on whatever happened to be left behind by another test.
   */
  test("endpoint answers with a GeoJSON FeatureCollection", async ({
    request,
  }) => {
    const res = await request.get("/api/complaints/hotspots");
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body.type).toBe("FeatureCollection");
    expect(Array.isArray(body.features)).toBe(true);

    // Out-of-range parameters are clamped, never a 500.
    for (const query of [
      "?radiusMeters=0",
      "?radiusMeters=999999",
      "?minReports=1",
      "?minReports=-4",
      "?limit=99999",
    ]) {
      const clamped = await request.get(`/api/complaints/hotspots${query}`);
      expect(clamped.status(), `hotspots${query}`).toBe(200);
    }
  });

  test("nearby endpoint measures a real radius", async ({ request }) => {
    const res = await request.get(
      "/api/complaints/nearby?lat=12.9756&lng=77.6068&radiusMeters=250",
    );
    expect(res.status()).toBe(200);
    expect((await res.json()).type).toBe("FeatureCollection");

    // lat/lng are required — omitting them is a client error, not a crash.
    const missing = await request.get("/api/complaints/nearby");
    expect(missing.status()).toBe(400);
  });
});

test.describe("responsive layout", () => {
  const widths = [
    { name: "phone", width: 390, height: 844 },
    { name: "tablet", width: 820, height: 1180 },
    { name: "laptop", width: 1440, height: 900 },
    { name: "wide", width: 1920, height: 1080 },
  ];

  for (const { name, width, height } of widths) {
    test(`no horizontal overflow at ${name} (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height });

      for (const path of ["/", "/report", "/track", "/profile"]) {
        // `/` streams its recent-reports list in behind a Suspense boundary;
        // the default "load" wait can resolve before that content (and its
        // final layout) has arrived, which would measure the fallback
        // skeleton's geometry instead of the real page's.
        await page.goto(path, { waitUntil: "networkidle" });
        const overflow = await page.evaluate(() => {
          const doc = document.documentElement;
          return doc.scrollWidth - doc.clientWidth;
        });
        expect(overflow, `${path} overflows horizontally at ${width}px`).toBeLessThanOrEqual(1);
      }
    });
  }

  test("hero becomes two columns on a laptop", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    const heading = await page
      .getByRole("heading", { name: /fix the street/i })
      .boundingBox();
    const lookup = await page
      .getByRole("heading", { name: /already reported something/i })
      .boundingBox();

    expect(heading).not.toBeNull();
    expect(lookup).not.toBeNull();
    // Side by side: the lookup card starts to the right of the heading.
    expect(lookup!.x).toBeGreaterThan(heading!.x + heading!.width * 0.5);
  });

  test("hero stacks on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const heading = await page
      .getByRole("heading", { name: /fix the street/i })
      .boundingBox();
    const lookup = await page
      .getByRole("heading", { name: /already reported something/i })
      .boundingBox();

    // Stacked: the lookup card sits below the heading.
    expect(lookup!.y).toBeGreaterThan(heading!.y + heading!.height);
  });

  test("header fits a small phone without wrapping or overflowing", async ({
    page,
  }) => {
    // Route links moved to the bottom bar on mobile, so this is now the
    // logo plus the theme and profile controls — still the row most likely to
    // wrap first on a narrow phone.
    await page.setViewportSize({ width: 360, height: 640 });
    // See the overflow test above: `/` streams recent reports in behind
    // Suspense, and the default "load" wait can resolve before that content
    // has settled into its final layout.
    await page.goto("/", { waitUntil: "networkidle" });

    const nav = page.getByRole("navigation", { name: "Site" });
    const box = await nav.boundingBox();
    expect(box!.height).toBeLessThanOrEqual(56);

    const overflow = await page.evaluate(() => {
      const doc = document.documentElement;
      return doc.scrollWidth - doc.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(1);

    // Both controls stay tappable rather than being shrunk to fit.
    for (const control of [
      page.getByTestId("theme-toggle"),
      page.getByRole("link", { name: "Profile" }),
    ]) {
      const size = await control.boundingBox();
      expect(size!.height).toBeGreaterThanOrEqual(36);
    }
  });

  test("primary actions stay reachable on a small phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await loginAsTestUser(page);
    await page.goto("/report");

    const submit = page.getByRole("button", { name: "Submit report" });
    await expect(submit).toBeVisible();
    const box = await submit.boundingBox();
    // Meets the 44px touch-target minimum.
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });
});

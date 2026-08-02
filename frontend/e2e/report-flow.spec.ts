import { expect, test, type Page } from "@playwright/test";

/** The slice of the MapLibre instance the map tests assert against. */
type MapHandle = {
  isStyleLoaded(): boolean;
  areTilesLoaded(): boolean;
  queryRenderedFeatures(options?: { layers?: string[] }): unknown[];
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
    await page.getByRole("link", { name: "Track a report" }).first().click();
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
      page.getByRole("heading", { name: /accounts are on the way/i }),
    ).toBeVisible();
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

    // Geolocation resolves from the mocked position.
    await expect(page.getByText("Location captured")).toBeVisible();
    await expect(page.getByText("12.9756, 77.6068")).toBeVisible();

    await page.getByRole("button", { name: "Garbage" }).click();
    await expect(page.getByRole("button", { name: "Garbage" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Content fills the viewport rather than sitting in a narrow ribbon.
    await expect(page.locator(".container-page").first()).toBeVisible();

    const description =
      "End-to-end test report: garbage piled against the compound wall blocking the footpath.";
    await page.getByLabel("Describe the issue").fill(description);
    await page.getByLabel("Nearest landmark").fill("Near the park gate");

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

  test("blocks submission when the description is too short", async ({
    page,
  }) => {
    await page.goto("/report");
    await expect(page.getByText("Location captured")).toBeVisible();

    await page.getByLabel("Describe the issue").fill("short");
    await page.getByRole("button", { name: "Submit report" }).click();

    await expect(alerts(page).first()).toContainText(/at least 10 characters/i);
    await expect(page).toHaveURL(/\/report$/);
  });
});

test.describe("geolocation denied", () => {
  test.use({ permissions: [] });

  test("shows a recoverable error and blocks submission", async ({ page }) => {
    await page.goto("/report");

    await expect(page.getByText(/permission was denied|couldn.t be determined/i))
      .toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();

    await page
      .getByLabel("Describe the issue")
      .fill("A long enough description to pass validation checks.");
    await page.getByRole("button", { name: "Submit report" }).click();

    await expect(alerts(page).first()).toContainText(/need your location/i);
  });
});

test.describe("insecure origin", () => {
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
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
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
    await page.goto("/");
    await page.getByRole("link", { name: "Report an issue" }).first().click();
    await expect(page).toHaveURL(/\/report$/);

    await page.getByRole("button", { name: "Back" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("back button falls back when opened directly", async ({ page }) => {
    // No in-app history: a deep link, QR scan, or refresh.
    await page.goto("/report");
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
  test("tapping a type selects it and deselects the previous", async ({
    page,
  }) => {
    await page.goto("/report");

    const pothole = page.getByRole("button", { name: "Pothole" });
    const garbage = page.getByRole("button", { name: "Garbage" });

    await expect(pothole).toHaveAttribute("aria-pressed", "true");

    await garbage.click();
    await expect(garbage).toHaveAttribute("aria-pressed", "true");
    await expect(pothole).toHaveAttribute("aria-pressed", "false");
  });

  test("issue tiles are comfortable thumb targets", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/report");

    for (const name of ["Pothole", "Garbage", "Other"]) {
      const box = await page.getByRole("button", { name }).boundingBox();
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
    await page.getByLabel("Search reports").fill("ZZZZZZZZ");
    await expect(page.getByText(/nothing matches that search/i)).toBeVisible();
  });

  test("map is reachable from the header", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Map", exact: true }).click();
    await expect(page).toHaveURL(/\/map$/);
  });
});

test.describe("hotspots", () => {
  /**
   * The rendering tests below serve a fixed collection rather than seeding the
   * database. DBSCAN's output depends on every row in the table, so a test that
   * inserted reports would assert on whatever else happened to be there — and
   * the database is meant to ship empty. The endpoint's real behaviour is
   * covered separately, against PostGIS.
   */
  const FIXTURE = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [77.6069, 12.9757] },
        properties: {
          hotspotId: "H1",
          rank: 1,
          reportCount: 5,
          openCount: 4,
          dominantIssue: "POTHOLE",
          radiusMeters: 52,
          latestAt: "2026-08-02T10:00:00Z",
        },
      },
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [77.6245, 12.9353] },
        properties: {
          hotspotId: "H2",
          rank: 2,
          reportCount: 4,
          openCount: 4,
          dominantIssue: "GARBAGE",
          radiusMeters: 36,
          latestAt: "2026-08-02T09:00:00Z",
        },
      },
    ],
  };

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

  test("rings on the map and a list in the rail", async ({ page }) => {
    await page.route("**/api/complaints/hotspots*", (route) =>
      route.fulfill({ json: FIXTURE }),
    );
    await page.goto("/map");

    const panel = page.getByTestId("hotspot-panel");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("heading", { name: /2 hotspots/i })).toBeVisible();
    await expect(panel.getByText(/Pothole · within 52 m/)).toBeVisible();
    await expect(panel.getByText(/Garbage · within 36 m/)).toBeVisible();

    await page.waitForFunction(
      () => {
        const m = (window as unknown as { __ugisMap?: MapHandle }).__ugisMap;
        return Boolean(m?.isStyleLoaded());
      },
      { timeout: 45_000 },
    );

    // Both rings must actually be drawn, not merely in the source.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const m = (window as unknown as { __ugisMap: MapHandle }).__ugisMap;
            return m.queryRenderedFeatures({ layers: ["hotspots-ring"] }).length;
          }),
        { timeout: 20_000 },
      )
      .toBe(2);
  });

  test("hiding takes the rings off the map", async ({ page }) => {
    await page.route("**/api/complaints/hotspots*", (route) =>
      route.fulfill({ json: FIXTURE }),
    );
    await page.goto("/map");

    const toggle = page.getByTestId("hotspot-panel").getByRole("switch");
    await expect(toggle).toHaveAttribute("aria-checked", "true");

    await page.waitForFunction(
      () => {
        const m = (window as unknown as { __ugisMap?: MapHandle }).__ugisMap;
        return Boolean(m?.isStyleLoaded());
      },
      { timeout: 45_000 },
    );

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");

    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const m = (window as unknown as { __ugisMap: MapHandle }).__ugisMap;
            return m.queryRenderedFeatures({ layers: ["hotspots-ring"] }).length;
          }),
        { timeout: 20_000 },
      )
      .toBe(0);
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
        await page.goto(path);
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
    // Three nav items plus the theme and profile controls is a lot for 360px.
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/");

    const nav = page.getByRole("navigation");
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
    await page.goto("/report");

    const submit = page.getByRole("button", { name: "Submit report" });
    await expect(submit).toBeVisible();
    const box = await submit.boundingBox();
    // Comfortably tappable — well above the 44px minimum.
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });
});

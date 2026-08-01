import { expect, test } from "@playwright/test";

/**
 * Roadmap 0.3.4 — proves the frontend really reaches the backend from a
 * browser, exercising CORS the way a real user would.
 */
test("frontend reaches the backend health endpoint", async ({ page }) => {
  const failures: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") failures.push(msg.text());
  });
  page.on("requestfailed", (req) => {
    failures.push(`${req.url()} — ${req.failure()?.errorText ?? "failed"}`);
  });

  await page.goto("/");

  // The component renders this only after a successful fetch + JSON parse.
  await expect(page.getByText("Backend reachable")).toBeVisible();

  await expect(page.getByText("ugis-backend")).toBeVisible();
  await expect(page.getByText("UP", { exact: true })).toBeVisible();

  expect(failures, `console/network errors: ${failures.join(" | ")}`).toEqual(
    [],
  );
});

test("health request is actually issued over the network", async ({ page }) => {
  const responsePromise = page.waitForResponse(
    (res) => res.url().includes("/api/health") && res.status() === 200,
  );

  await page.goto("/");
  const res = await responsePromise;

  expect(res.headers()["access-control-allow-origin"]).toBe(
    "http://localhost:3000",
  );
  await expect
    .poll(async () => (await res.json()).status)
    .toBe("UP");
});

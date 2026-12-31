import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const entryKey = "a".repeat(64);
const yardKey = "b".repeat(64);
const tabProof = "c".repeat(48);

async function prepareCameraPins(page: Page) {
	await page.addInitScript((proof) => {
		sessionStorage.setItem("homeos.cameraPilot.proof", proof);
	}, tabProof);
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({
			json: [
				{ key: entryKey, name: "Entry", live: true },
				{ key: yardKey, name: "Yard", live: false },
			],
		}),
	);
}

test("an unavailable pinned camera keeps keyboard focus on the Cameras page", async ({
	page,
}) => {
	// Arrange
	await prepareCameraPins(page);
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) =>
		route.fulfill({ status: 503 }),
	);
	await page.goto("/#overview");
	const widget = page.getByRole("article", { name: "Cameras", exact: true });
	await widget.getByText("Choose cameras", { exact: true }).click();
	await widget.getByRole("checkbox", { name: "Yard" }).check();
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({ json: [] }),
	);

	// Act
	await widget.getByRole("link", { name: "Open Yard" }).press("Enter");

	// Assert
	await expect(
		page
			.getByRole("main")
			.locator("header")
			.getByText("That camera is no longer available."),
		"The wall reports the missing camera",
	).toBeVisible();
	await expect(
		page.getByRole("main", { name: "Cameras" }),
		"A missing tile leaves the destination focused",
	).toBeFocused();
});

test("Overview saves camera pins and layout and opens the selected camera", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 1440, height: 900 });
	await prepareCameraPins(page);
	const previewRequests: string[] = [];
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) => {
		previewRequests.push(new URL(route.request().url()).pathname);
		return route.fulfill({
			path: "src/features/cameras/demo/entrance.png",
			contentType: "image/png",
		});
	});
	await page.route("**/api/v1/camera-pilot/cameras/*/images", (route) =>
		route.fulfill({ status: 503 }),
	);
	await page.goto("/");
	const widget = page.getByRole("article", { name: "Cameras", exact: true });

	// Act and assert
	await widget.getByText("Choose cameras", { exact: true }).click();
	await widget.getByRole("checkbox", { name: "Yard" }).check();
	await expect(
		widget.getByRole("img", { name: "Yard preview" }),
		"The pinned camera displays its thumbnail",
	).toBeVisible();
	expect(
		previewRequests,
		"Only the pinned camera should request a preview on Overview",
	).toEqual([`/api/v1/camera-pilot/cameras/${yardKey}/snapshot`]);
	await page.getByText("Panel order", { exact: true }).click();
	await page.getByLabel("Cameras widget position").selectOption("2");
	await page.getByText("Display settings", { exact: true }).click();
	const fullWidth = (await widget.boundingBox())?.width ?? 0;
	await page.getByLabel("Cameras width").selectOption("compact");
	await page.reload();
	await expect(
		page.locator("main > article:visible").nth(0),
		"Position two is preserved, with the first panel hidden by default in Local",
	).toHaveAccessibleName("Cameras");
	await expect(widget, "Compact widget width survives reload").toHaveClass(
		"compact",
	);
	expect(
		(await widget.boundingBox())?.width ?? 0,
		"Compact makes the widget visibly narrower on desktop",
	).toBeLessThan(fullWidth);
	await expect(
		widget.getByRole("link", { name: "Open Yard" }),
		"The saved pin survives reload",
	).toBeVisible();
	await expect(
		widget.getByRole("link", { name: "Open Entry" }),
		"An unpinned camera does not appear in the widget",
	).toHaveCount(0);
	const results = await new AxeBuilder({ page })
		.include('article[aria-label="Cameras"]')
		.analyze();
	expect(
		results.violations,
		"The camera widget has no automated accessibility violations",
	).toEqual([]);
	const request = page.waitForRequest((request) =>
		request.url().includes(`/${yardKey}/images`),
	);
	await widget.getByRole("link", { name: "Open Yard" }).press("Enter");
	expect(
		(await request).headers()["x-homeos-camera-proof"],
		"The selected camera opens through the protected relay",
	).toBe(tabProof);
	await expect(
		page,
		"The widget opens the Cameras page without putting an identifier in the URL",
	).toHaveURL(/#cameras$/);
	await expect(
		page.getByRole("heading", { name: "Yard" }),
		"Keyboard focus lands on the selected camera",
	).toBeFocused();
	await expect(
		page.getByRole("article", { name: "Entry" }),
		"Other cameras remain available in the full wall",
	).toBeVisible();

	await page.goBack();
	await widget.getByText("Choose cameras", { exact: true }).click();
	await expect(
		widget.locator("hos-field select"),
		"Pinned camera playback should follow the same Settings field standard",
	).toHaveAccessibleName("Open pinned cameras with");
	await expect(
		widget
			.locator("hos-button button")
			.filter({ hasText: "Clear camera pins" }),
		"Clearing pins should use the shared secondary action",
	).toBeVisible();
	await widget.getByLabel("Open pinned cameras with").selectOption("snapshot");
	await page.reload();
	await widget.getByText("Choose cameras", { exact: true }).click();
	await expect(
		widget.getByLabel("Open pinned cameras with"),
		"This screen remembers that shortcuts should show snapshots first",
	).toHaveValue("snapshot");
	const imageStarts: string[] = [];
	page.on("request", (request) => {
		if (
			request.method() === "POST" &&
			request.url().endsWith(`/${yardKey}/images`)
		)
			imageStarts.push(request.url());
	});
	await widget.getByRole("link", { name: "Open Yard" }).click();
	await expect(
		page.getByRole("heading", { name: "Yard" }),
		"Snapshot mode focuses the selected tile",
	).toBeFocused();
	const selectedTile = page.getByRole("article", { name: "Yard" });
	await expect(
		selectedTile.getByRole("img", { name: "Yard preview" }),
		"Snapshot mode shows the current thumbnail",
	).toBeVisible();
	expect(imageStarts, "Snapshot mode leaves the stream stopped").toEqual([]);
	await expect(
		selectedTile.getByRole("button", { name: "Watch image stream" }),
		"Live playback is still available by choice",
	).toBeEnabled();

	await page.goBack();
	await page.getByText("Display settings", { exact: true }).click();
	const showCameras = page.getByRole("checkbox", {
		name: "Show Cameras on Overview",
	});
	await showCameras.uncheck();
	await expect(
		widget,
		"Hiding the widget removes it from Overview",
	).toBeHidden();
	await showCameras.check();
	await widget.getByText("Choose cameras", { exact: true }).click();
	await widget.getByRole("checkbox", { name: "Yard" }).uncheck();
	await page.reload();
	await expect(
		widget.getByRole("link", { name: "Open Yard" }),
		"Unpinning persists across a reload",
	).toHaveCount(0);
});

test("an unpaired Overview never loads saved camera media", async ({
	page,
}) => {
	// Arrange
	await page.addInitScript((key) => {
		localStorage.setItem("homeos.cameraPilot.pins", JSON.stringify([key]));
	}, yardKey);
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	const requests: string[] = [];
	page.on("request", (request) => {
		if (request.url().includes("/camera-pilot/")) requests.push(request.url());
	});

	// Act
	await page.goto("/");

	// Assert
	const widget = page.getByRole("article", { name: "Cameras", exact: true });
	await expect(
		widget.getByRole("link", { name: "Open Home Assistant Settings" }),
		"The widget leads an unpaired browser to setup",
	).toBeVisible();
	expect(
		requests,
		"Saved pins must not trigger protected requests without tab pairing",
	).toEqual([]);
});

test("camera widget copies retain distinct pins and open modes after reload", async ({
	page,
}) => {
	// Arrange
	await prepareCameraPins(page);
	await page.route("**/api/**/cameras/*/snapshot", (route) =>
		route.fulfill({ status: 503 }),
	);
	await page.goto("/#overview");
	const original = page.getByRole("article", { name: "Cameras", exact: true });
	const copy = page.getByRole("article", {
		name: "Cameras copy 1",
		exact: true,
	});
	await original.getByText("Choose cameras", { exact: true }).click();
	await original.getByRole("checkbox", { name: "Yard" }).check();
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByText("Widget appearance", { exact: true }).click();
	await page
		.getByLabel("Choose widget", { exact: true })
		.selectOption({ label: "Cameras" });

	// Act
	await page
		.getByRole("button", { name: "Duplicate widget", exact: true })
		.click();
	await copy.getByText("Choose cameras", { exact: true }).click();
	await expect(
		copy.getByRole("checkbox", { name: "Yard" }),
		"The new instance starts with the current pins",
	).toBeChecked();
	await copy.getByRole("checkbox", { name: "Yard" }).uncheck();
	await copy.getByRole("checkbox", { name: "Entry" }).check();
	await copy.getByLabel("Open pinned cameras with").selectOption("snapshot");
	await page.reload();

	// Assert
	await expect(
		original.getByRole("link", { name: "Open Yard" }),
		"The original keeps its pin",
	).toBeVisible();
	await expect(
		copy.getByRole("link", { name: "Open Entry" }),
		"The copy keeps its own pin",
	).toBeVisible();
	await expect(
		copy.getByRole("link", { name: "Open Yard" }),
		"Unpinning on the copy leaves no stale link",
	).toHaveCount(0);
	await original.getByText("Choose cameras", { exact: true }).click();
	await copy.getByText("Choose cameras", { exact: true }).click();
	await expect(
		copy.getByLabel("Open pinned cameras with"),
		"The copy remembers its opening mode",
	).toHaveValue("snapshot");
	await expect(
		original.getByLabel("Open pinned cameras with"),
		"The source keeps its previous opening mode",
	).not.toHaveValue("snapshot");
});

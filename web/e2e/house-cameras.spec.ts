import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const VIEWPORTS = [
	{ name: "desktop", width: 1600, height: 1000 },
	{ name: "wall", width: 1280, height: 800 },
	{ name: "phone", width: 430, height: 932 },
] as const;

async function seedTheme(page: Page, mode: "light" | "dark") {
	await page.addInitScript((value) => {
		localStorage.setItem(
			"homeos.appearance.v1",
			JSON.stringify({ schemaVersion: 1, mode: value }),
		);
	}, mode);
}

async function seedPlan(page: Page) {
	await page.addInitScript(() => {
		localStorage.setItem("homeos.preview.house.plan.v1", "true");
	});
}

async function expectTouchTarget(control: Locator, label: string) {
	const box = await control.boundingBox();
	expect(
		box?.height,
		`${label} should be at least 44 CSS pixels tall`,
	).toBeGreaterThanOrEqual(44);
	expect(
		box?.width,
		`${label} should be at least 44 CSS pixels wide`,
	).toBeGreaterThanOrEqual(44);
}

async function expectNoHorizontalOverflow(page: Page, label: string) {
	expect(
		await page.evaluate(
			() =>
				document.documentElement.scrollWidth <=
				document.documentElement.clientWidth,
		),
		`${label} should not overflow horizontally`,
	).toBe(true);
}

async function resolvedColor(page: Page, token: string) {
	return page.evaluate((name) => {
		const probe = document.createElement("span");
		probe.style.color = `var(${name})`;
		document.body.append(probe);
		const color = getComputedStyle(probe).color;
		probe.remove();
		return color;
	}, token);
}

async function expectBorders(fields: Locator[]) {
	for (const field of fields) {
		await expect(field, "Each migrated field should be visible").toBeVisible();
		const border = await field.evaluate((element) => {
			const style = getComputedStyle(element);
			return {
				width: Number.parseFloat(style.borderTopWidth),
				color: style.borderTopColor,
			};
		});
		expect(
			border.width,
			"A migrated text field should draw a visible border",
		).toBeGreaterThanOrEqual(1);
		expect(
			border.color,
			"A migrated text field border should not be transparent",
		).not.toBe("rgba(0, 0, 0, 0)");
	}
}

async function mockLocalCameras(page: Page, cameras: unknown[]) {
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.addInitScript(() =>
		sessionStorage.setItem(
			"homeos.cameraPilot.proof",
			"1234567890abcdef".repeat(3),
		),
	);
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({ json: cameras }),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) =>
		route.fulfill({
			path: "src/features/cameras/demo/entrance.png",
			contentType: "image/png",
		}),
	);
}

test("House primary heading is ready before the scene finishes loading", async ({
	page,
}) => {
	// Arrange
	await page.route(
		/house-scene|house-renderer|renderer-shaders/,
		async (route) => {
			await new Promise((resolve) => setTimeout(resolve, 8000));
			await route.continue();
		},
	);
	await page.setViewportSize({ width: 1280, height: 800 });
	// Act
	await page.goto("/#house");
	// Assert
	await expect(
		page.getByRole("heading", { level: 1, name: "3D house" }),
		"The House heading should render without waiting for WebGL or scene chunks",
	).toBeVisible();
	await expect(
		page.locator("homeos-house[data-ready='true']"),
		"House should expose a ready signal that does not wait for the scene",
	).toBeVisible();
});

test("House uses Direction D house view, room control and whole-home cards", async ({
	page,
}) => {
	// Arrange
	await seedPlan(page);
	await page.setViewportSize({ width: 1600, height: 1000 });
	// Act
	await page.goto("/#house");
	const house = page.locator("homeos-house");
	// Assert
	await expect(
		house.getByRole("heading", { level: 1, name: "3D house" }),
		"House should keep its primary heading",
	).toBeVisible();
	await expect(
		house.getByRole("heading", { name: "House view" }),
		"The scene should sit in a House view card",
	).toBeVisible();
	await expect(
		house.getByRole("heading", { name: /Room control/ }),
		"Room controls should sit in their own card",
	).toBeVisible();
	await expect(
		house.getByRole("heading", { name: /Whole home/ }),
		"Whole-home scenes should sit in their own card",
	).toBeVisible();
	await expect(
		house.locator("[data-house-layout]"),
		"Desktop house should use the two-column layout",
	).toBeVisible();
	for (const name of [
		"Overview",
		"Top view",
		"Walk",
		"Tour",
		"3D view",
		"Light",
		"Close-up",
		"Fan",
		"Day",
		"Evening",
		"All lights off",
	]) {
		await expect(
			house.getByRole("button", { name, exact: true }),
			`${name} should stay available on the house screen`,
		).toBeVisible();
	}
	await expect(
		house.getByText("Brightness 0%"),
		"Brightness should show its labelled percentage beside the slider",
	).toBeVisible();
	await expect(
		house.getByLabel("Brightness"),
		"The brightness slider should announce the labelled percentage",
	).toHaveAttribute("aria-valuetext", "Brightness 0%");
	const fan = house.getByRole("button", { name: "Fan", exact: true });
	await expect(
		fan,
		"Fan should start pressed in the simulated house",
	).toHaveAttribute("aria-pressed", "true");
	await expect(
		fan.locator("hos-icon"),
		"Pressed Fan should show a non-colour check cue",
	).toBeVisible();
	const roomCard = house.locator("hos-card").filter({
		has: page.getByRole("heading", { name: /Room control/ }),
	});
	const homeCard = house.locator("hos-card").filter({
		has: page.getByRole("heading", { name: /Whole home/ }),
	});
	const roomBox = await roomCard.boundingBox();
	const homeBox = await homeCard.boundingBox();
	expect(
		(homeBox?.y ?? 0) - ((roomBox?.y ?? 0) + (roomBox?.height ?? 0)),
		"Whole home should sit a uniform gap below Room control",
	).toBeLessThanOrEqual(24);
	const overview = house.getByRole("button", { name: "Overview", exact: true });
	const overviewBox = await overview.boundingBox();
	expect(
		(overviewBox?.y ?? 0) + (overviewBox?.height ?? 0),
		"The view toolbar should stay fully visible at 1600 by 1000",
	).toBeLessThanOrEqual(1000);
});

test("Cameras uses Direction D tiles and a Soft Violet viewer", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 1600, height: 1000 });
	// Act
	await page.goto("/#cameras");
	const cameras = page.locator("homeos-camera-wall");
	// Assert
	await expect(
		cameras.getByRole("heading", { level: 1, name: "Cameras" }),
		"Cameras should keep its primary heading",
	).toBeVisible();
	await expect(
		cameras.locator("[data-camera-grid]"),
		"Camera tiles should sit on the Direction D grid",
	).toBeVisible();
	await expect(
		cameras.getByRole("button", { name: "Open Demo entrance" }),
		"The entrance tile should keep its Open action",
	).toBeVisible();
	await expect(
		cameras.locator("[data-camera-status='live']"),
		"The live camera should show a Live status chip",
	).toContainText("Live");
	await expect(
		cameras.locator("[data-camera-status='snapshot']"),
		"The snapshot camera should show a Snapshot status chip",
	).toContainText("Snapshot");
	await expect(
		cameras.locator("[data-camera-status='offline']"),
		"The offline simulated camera should show an Offline status chip",
	).toContainText("Offline");
	await expect(
		cameras.getByText("Updated 8s ago"),
		"Camera tiles should show the simulated last-updated time",
	).toBeVisible();
	const cameraColumns = await cameras
		.locator("[data-camera-grid]")
		.evaluate(
			(grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length,
		);
	expect(
		cameraColumns,
		"The desktop camera grid should use three columns at 1600 px",
	).toBe(3);
	const decoded = await cameras
		.locator("img")
		.evaluateAll((images) =>
			images.every(
				(image) =>
					image instanceof HTMLImageElement &&
					image.complete &&
					image.naturalWidth > 0,
			),
		);
	expect(
		decoded,
		"Development camera thumbnails should decode as local placeholder images",
	).toBe(true);
	await cameras.getByRole("button", { name: "Open Demo entrance" }).click();
	const viewer = page.getByRole("dialog", { name: "Demo entrance" });
	await expect(viewer, "The camera viewer should open").toBeVisible();
	await expect(
		viewer.getByRole("button", { name: "Close" }),
		"The viewer should keep Close",
	).toBeVisible();
	await expect(
		viewer.getByRole("button", { name: "Retry live preview" }),
		"Retry live preview should stay in the viewer chrome",
	).toBeVisible();
});

for (const viewport of VIEWPORTS) {
	test(`House and Cameras fit ${viewport.name} without horizontal overflow`, async ({
		page,
	}) => {
		// Arrange
		await seedPlan(page);
		await page.setViewportSize({
			width: viewport.width,
			height: viewport.height,
		});
		// Act
		await page.goto("/#house");
		const house = page.locator("homeos-house");
		await expect(
			house.locator("[data-house-layout]"),
			"House should render the layout before the overflow check",
		).toBeVisible();
		const houseColumns = await house
			.locator("[data-house-layout]")
			.evaluate(
				(layout) =>
					getComputedStyle(layout).gridTemplateColumns.split(" ").length,
			);
		await expectNoHorizontalOverflow(page, `House at ${viewport.name}`);
		await page.goto("/#cameras");
		const cameras = page.locator("homeos-camera-wall");
		await expect(
			cameras.locator("[data-camera-grid]"),
			"Cameras should render the grid before the overflow check",
		).toBeVisible();
		// Assert
		expect(
			houseColumns,
			`House at ${viewport.name} should use the expected column count`,
		).toBe(viewport.name === "phone" ? 1 : 2);
		await expectNoHorizontalOverflow(page, `Cameras at ${viewport.name}`);
	});
}

test("phone House and Cameras keep a readable single-column stack", async ({
	page,
}) => {
	// Arrange
	await seedPlan(page);
	await page.setViewportSize({ width: 430, height: 932 });
	await page.goto("/#house");
	const house = page.locator("homeos-house");
	await expect(
		house.getByRole("heading", { name: "House view" }),
		"Phone house should show the House view card before measuring",
	).toBeVisible();
	// Act
	const houseColumns = await house
		.locator("[data-house-layout]")
		.evaluate(
			(layout) =>
				getComputedStyle(layout).gridTemplateColumns.split(" ").length,
		);
	const toolbar = house.getByRole("toolbar", { name: "View controls" });
	await expect(
		toolbar,
		"The phone view toolbar should stay available",
	).toBeVisible();
	const toolbarBox = await toolbar.boundingBox();
	const tabBar = page.getByRole("navigation", { name: "Dashboard tabs" });
	const tabBox = await tabBar.boundingBox();
	const overflow = await toolbar.evaluate((element) => {
		const style = getComputedStyle(element);
		return {
			wrap: style.flexWrap,
			overflowX: style.overflowX,
		};
	});
	const planLabel = house.locator(".plan text").first();
	await expect(
		planLabel,
		"The phone 2D plan should show a room label",
	).toBeVisible();
	const fontSize = await planLabel.evaluate((element) => {
		const text = element as SVGTextElement;
		const matrix = text.getScreenCTM();
		return (
			Number.parseFloat(getComputedStyle(text).fontSize) * (matrix?.a ?? 1)
		);
	});
	await page.goto("/#cameras");
	const tile = page
		.locator("[data-camera-grid] article, [data-camera-grid] hos-card")
		.first();
	await expect(tile, "A phone camera tile should render").toBeVisible();
	const tileBox = await tile.boundingBox();
	// Assert
	expect(houseColumns, "Phone house should use one layout column").toBe(1);
	expect(
		(toolbarBox?.y ?? 0) + (toolbarBox?.height ?? 0),
		"The phone view toolbar should sit above the tab bar",
	).toBeLessThanOrEqual(tabBox?.y ?? 932);
	expect(
		overflow.wrap === "wrap" ||
			overflow.overflowX === "auto" ||
			overflow.overflowX === "scroll",
		"The phone toolbar should wrap or scroll horizontally",
	).toBe(true);
	expect(
		fontSize,
		"Phone room labels should stay at least 12 CSS pixels",
	).toBeGreaterThanOrEqual(12);
	expect(
		fontSize,
		"Phone room labels should use a smaller size than the desktop chips",
	).toBeLessThanOrEqual(16);
	expect(
		tileBox?.width ?? 0,
		"The phone camera tile should use the readable column width",
	).toBeGreaterThanOrEqual(280);
	await expectNoHorizontalOverflow(page, "Phone cameras");
});

for (const mode of ["light", "dark"] as const) {
	test(`House and Cameras pass axe in ${mode} mode`, async ({ page }) => {
		// Arrange
		await seedPlan(page);
		await page.setViewportSize({ width: 1280, height: 800 });
		await seedTheme(page, mode);
		// Act
		await page.goto("/#house");
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode before the House scan`,
		).toHaveAttribute("data-theme", mode);
		await expect(
			page.getByRole("heading", { name: "House view" }),
			"House should finish rendering before the axe scan",
		).toBeVisible();
		const house = await new AxeBuilder({ page }).analyze();
		await page.goto("/#cameras");
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode before the Cameras scan`,
		).toHaveAttribute("data-theme", mode);
		await expect(
			page.getByRole("button", { name: "Open Demo entrance" }),
			"Cameras should finish rendering before the axe scan",
		).toBeVisible();
		const cameras = await new AxeBuilder({ page }).analyze();
		await page.getByRole("button", { name: "Open Demo entrance" }).click();
		await expect(
			page.getByRole("dialog", { name: "Demo entrance" }),
			"The camera viewer should open before the axe scan",
		).toBeVisible();
		const viewer = await new AxeBuilder({ page }).analyze();
		// Assert
		expect(house.violations, `House should pass axe in ${mode} mode`).toEqual(
			[],
		);
		expect(
			cameras.violations,
			`Cameras should pass axe in ${mode} mode`,
		).toEqual([]);
		expect(
			viewer.violations,
			`The camera viewer should pass axe in ${mode} mode`,
		).toEqual([]);
	});
}

test("House and camera controls meet 44 pixel touch targets", async ({
	page,
}) => {
	// Arrange
	await seedPlan(page);
	await page.setViewportSize({ width: 430, height: 932 });
	await page.goto("/#house");
	const house = page.locator("homeos-house");
	await expect(
		house.getByRole("button", { name: "Light", exact: true }),
		"House controls should render before measuring touch targets",
	).toBeVisible();
	const houseControls = house.locator(
		"button:visible, select:visible, input:visible, hos-button:visible",
	);
	const houseCount = await houseControls.count();
	// Act
	expect(houseCount, "The house screen should expose controls").toBeGreaterThan(
		5,
	);
	for (let index = 0; index < houseCount; index += 1) {
		const control = houseControls.nth(index);
		if (!(await control.isVisible())) continue;
		const name =
			(await control.getAttribute("aria-label")) ||
			(await control.evaluate((element) => element.textContent)) ||
			`house control ${index + 1}`;
		await expectTouchTarget(control, name.replace(/\s+/g, " ").trim());
	}
	await page.goto("/#cameras");
	await page.getByRole("button", { name: "Open Demo entrance" }).click();
	const viewer = page.getByRole("dialog", { name: "Demo entrance" });
	await expect(viewer, "The camera viewer should open").toBeVisible();
	const viewerControls = viewer.locator("button, input, select, textarea");
	const viewerCount = await viewerControls.count();
	// Assert
	expect(
		viewerCount,
		"The camera viewer should expose controls",
	).toBeGreaterThan(0);
	for (let index = 0; index < viewerCount; index += 1) {
		const control = viewerControls.nth(index);
		if (!(await control.isVisible())) continue;
		const name =
			(await control.getAttribute("aria-label")) ||
			(await control.evaluate((element) => element.textContent)) ||
			`viewer control ${index + 1}`;
		await expectTouchTarget(control, name.replace(/\s+/g, " ").trim());
	}
});

test("migrated house and camera fields keep a visible border", async ({
	page,
}) => {
	// Arrange
	await seedPlan(page);
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/#house");
	// Act
	await expectBorders([page.getByLabel("Select room")]);
	await mockLocalCameras(page, [
		{ key: "a".repeat(64), name: "Sample front entry", live: true },
		{ key: "b".repeat(64), name: "Sample courtyard", live: false },
	]);
	await page.goto("/#cameras");
	await page.reload();
	await page.getByRole("button", { name: "Arrange cameras" }).click();
	// Assert
	await expectBorders([page.getByLabel("Sample front entry tile width")]);
});

test("house and camera text uses the body font", async ({ page }) => {
	// Arrange
	await seedPlan(page);
	await page.goto("/#house");
	await expect(
		page.getByText("All controls are simulated"),
		"The simulated-controls note should render",
	).toBeVisible();
	// Act
	const houseFont = await page
		.locator("homeos-house")
		.evaluate((element) => getComputedStyle(element).fontFamily);
	await page.goto("/#cameras");
	const cameraFont = await page
		.locator("homeos-camera-wall")
		.evaluate((element) => getComputedStyle(element).fontFamily);
	// Assert
	expect(houseFont, "House chrome should use the body font").not.toMatch(
		/monospace/i,
	);
	expect(cameraFont, "Camera chrome should use the body font").not.toMatch(
		/monospace/i,
	);
});

test("keyboard focus draws the shared focus ring on the room select", async ({
	page,
}) => {
	// Arrange
	await seedPlan(page);
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/#house");
	const select = page.getByLabel("Select room");
	await expect(
		select,
		"The room select should be ready for keyboard focus",
	).toBeVisible();
	// Act
	await page.locator("body").click({ position: { x: 8, y: 8 } });
	for (let step = 0; step < 32; step += 1) {
		await page.keyboard.press("Tab");
		if (await select.evaluate((element) => element === document.activeElement))
			break;
	}
	const ring = await select.evaluate((element) => {
		const style = getComputedStyle(element);
		return {
			focused: element === document.activeElement,
			outlineColor: style.outlineColor,
			outlineWidth: Number.parseFloat(style.outlineWidth),
			shadow: style.boxShadow,
		};
	});
	const focus = await resolvedColor(page, "--hos-focus");
	// Assert
	expect(ring.focused, "Keyboard focus should land on the room select").toBe(
		true,
	);
	expect(
		ring.outlineColor === focus || ring.shadow.includes(focus),
		"A focused native select should use the shared focus colour",
	).toBe(true);
	expect(
		ring.outlineWidth,
		"A focused native select should draw a visible focus ring",
	).toBeGreaterThanOrEqual(2);
});

test("the Local camera wall keeps arrange, empty and recovery states", async ({
	page,
}) => {
	// Arrange
	await mockLocalCameras(page, [
		{ key: "a".repeat(64), name: "Sample front entry", live: true },
		{ key: "b".repeat(64), name: "Sample courtyard", live: false },
	]);
	await page.setViewportSize({ width: 1280, height: 800 });
	// Act
	await page.goto("/#cameras");
	await expect(
		page.getByRole("heading", { level: 1, name: "Cameras" }),
		"The Local wall should keep the Cameras heading",
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Watch live" }),
		"A live camera should keep Watch live",
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Watch image stream" }),
		"An image camera should keep Watch image stream",
	).toBeVisible();
	await page.getByRole("button", { name: "Arrange cameras" }).click();
	// Assert
	await expect(
		page.getByRole("button", { name: "Reset camera layout" }),
		"Arrange mode should keep Reset camera layout",
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Move Sample front entry earlier" }),
		"Arrange mode should keep Earlier",
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Move Sample front entry later" }),
		"Arrange mode should keep Later",
	).toBeVisible();
	await expectTouchTarget(
		page.locator(".drag-handle").first(),
		"Camera drag handle",
	);
});

test("an unpaired Local camera wall offers Home Assistant Settings", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({ status: 401, json: { title: "Pair this browser." } }),
	);
	// Act
	await page.goto("/#cameras");
	// Assert
	await expect(
		page.getByRole("link", { name: "Open Home Assistant Settings" }),
		"An unpaired wall should keep the Settings recovery link",
	).toBeVisible();
});

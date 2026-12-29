import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

test.describe.configure({ mode: "serial" });

const linkedSnapshot = {
	status: "updated",
	connectionMethod: "token",
	updatedAt: "2026-12-27T20:03:38.4158522+00:00",
	accountLinking: true,
	entities: [
		{
			id: "id-backyard",
			name: "Backyard",
			value: "unavailable",
			group: "Cameras",
			camera: true,
			native: false,
		},
		{
			id: "id-front-porch",
			name: "Front porch",
			value: "idle",
			group: "Cameras",
			camera: true,
			native: true,
		},
		{
			id: "id-downstairs-vacuum",
			name: "Downstairs vacuum",
			value: "docked",
			group: "Cleaning",
			camera: false,
			native: false,
		},
		{
			id: "id-bedroom-fan",
			name: "Bedroom fan",
			value: "on",
			group: "Climate",
			camera: false,
			native: false,
		},
		{
			id: "id-thermostat",
			name: "Thermostat",
			value: "heat",
			group: "Climate",
			camera: false,
			native: false,
		},
		{
			id: "id-hallway",
			name: "Hallway",
			value: "unavailable",
			group: "Lights",
			camera: false,
			native: false,
		},
		{
			id: "id-kitchen-lights",
			name: "Kitchen lights",
			value: "on",
			group: "Lights",
			camera: false,
			native: false,
		},
		{
			id: "id-living-room-lamp",
			name: "Living room lamp",
			value: "off",
			group: "Lights",
			camera: false,
			native: false,
		},
		{
			id: "id-living-room-tv",
			name: "Living room TV",
			value: "paused",
			group: "Media",
			camera: false,
			native: false,
		},
		{
			id: "id-sample-phone",
			name: "Sample phone",
			value: "home",
			group: "Network",
			camera: false,
			native: false,
		},
		{
			id: "id-front-door",
			name: "Front door",
			value: "off",
			group: "Sensors",
			camera: false,
			native: false,
		},
		{
			id: "id-garage-power",
			name: "Garage power",
			value: "unavailable",
			group: "Sensors",
			camera: false,
			native: false,
		},
		{
			id: "id-living-room-temperature",
			name: "Living room temperature",
			value: "70.2 °F",
			group: "Sensors",
			camera: false,
			native: false,
		},
		{
			id: "id-outdoor-humidity",
			name: "Outdoor humidity",
			value: "48 %",
			group: "Sensors",
			camera: false,
			native: false,
		},
		{
			id: "id-thermostat-mode",
			name: "Thermostat mode",
			value: "eco",
			group: "Settings",
			camera: false,
			native: false,
		},
		{
			id: "id-coffee-maker",
			name: "Coffee maker",
			value: "off",
			group: "Switches",
			camera: false,
			native: false,
		},
		{
			id: "id-next-dawn",
			name: "Next dawn",
			value: "2026-12-14T12:52:00+00:00",
			group: "System",
			camera: false,
			native: false,
		},
		{
			id: "id-home-forecast",
			name: "Home forecast",
			value: "cloudy · 41°F",
			group: "Weather",
			camera: false,
			native: false,
		},
	],
} as const;

const disconnectedSnapshot = {
	status: "disconnected",
	connectionMethod: "none",
	updatedAt: null,
	accountLinking: true,
	entities: [],
} as const;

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

async function mockDevices(page: Page, snapshot: unknown) {
	await page.unroute("**/api/v1/devices");
	await page.route("**/api/v1/devices", (route) => {
		if (new URL(route.request().url()).pathname !== "/api/v1/devices")
			return route.continue();
		return route.fulfill({ json: snapshot });
	});
}

async function linkSample(page: Page) {
	await mockDevices(page, linkedSnapshot);
}

test("Devices uses the Direction D heading, summary, filters and entity cards", async ({
	page,
}) => {
	// Arrange
	await linkSample(page);
	await page.setViewportSize({ width: 1600, height: 1000 });
	// Act
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	// Assert
	await expect(
		devices.getByRole("heading", { level: 1, name: "Devices" }),
		"Devices should present the Direction D heading",
	).toBeVisible({ timeout: 3000 });
	await expect(
		devices.locator(".summary"),
		"The header should summarise the Home Assistant state count",
	).toContainText("18 states");
	await expect(
		devices.locator(".summary"),
		"The header should show the refreshed time",
	).toContainText(/refreshed|Synced/);
	await expect(
		devices.getByText("Home Assistant connected using a manual token"),
		"Devices should keep the connection-method line",
	).toBeVisible();
	await expect(
		devices.getByRole("link", { name: "Manage connection" }),
		"Devices should keep the Manage connection shortcut",
	).toBeVisible();
	await expect(
		devices.getByText("Device states are read-only here."),
		"Devices should keep the read-only explanation",
	).toBeVisible();
	await expect(
		devices.getByRole("searchbox", { name: "Filter entities" }),
		"Devices should keep entity search",
	).toBeVisible();
	await expect(
		devices.getByRole("combobox", { name: "Entity category" }),
		"Devices should keep the category select",
	).toBeVisible();
	await expect(
		devices.getByRole("button", { name: "All", exact: true }),
		"Devices should keep category chips",
	).toBeVisible();
	await expect(
		devices.getByRole("button", { name: /Favorites/ }),
		"Devices should keep the Favorites chip",
	).toBeVisible();
	await expect(
		devices.locator("[data-entity-card]"),
		"Every synthetic state should render as a Direction D card",
	).toHaveCount(18);
	await expect(
		devices.getByText("Living room TV"),
		"Media states should stay visible",
	).toBeVisible();
	await expect(
		devices.locator("[data-unavailable]"),
		"Unavailable entities should use the dashed treatment",
	).toHaveCount(3);
});

test("Devices keeps favorites, Overview glance cards and Open devices targets", async ({
	page,
}) => {
	// Arrange
	await linkSample(page);
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	await expect(
		devices.getByText("Kitchen lights"),
		"Linked devices should finish loading before starring",
	).toBeVisible({ timeout: 3000 });
	// Act
	await devices
		.getByRole("button", { name: "Favorite Kitchen lights" })
		.click();
	await page.goto("/");
	const favorites = page.getByRole("article", { name: "Device favorites" });
	const states = page.getByRole("article", { name: "Device states" });
	const openFavorites = favorites.getByRole("link", { name: "Open devices" });
	const openStates = states.getByRole("link", { name: "Open devices" });
	// Assert
	await expect(
		states.getByText("3 unavailable"),
		"The Overview Device states card should keep its unavailable count",
	).toBeVisible({ timeout: 3000 });
	await expect(
		favorites.getByRole("button", { name: /Kitchen lights/ }),
		"The Overview favorites glance card should list the starred entity",
	).toBeVisible();
	await expectTouchTarget(openFavorites, "Device favorites Open devices");
	await expectTouchTarget(openStates, "Device states Open devices");
});

test("Devices shows stale, empty, loading and error recovery states", async ({
	page,
}) => {
	// Arrange
	await mockDevices(page, disconnectedSnapshot);
	await page.goto("/#devices");
	const empty = page.getByRole("region", { name: "Devices" });
	await expect(
		empty.getByRole("link", { name: "Open Settings" }),
		"Disconnected Devices should still point to Settings",
	).toBeVisible({ timeout: 3000 });
	await page.unroute("**/api/v1/devices");
	await page.route("**/api/v1/devices", async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 1500));
		await route.fulfill({ json: linkedSnapshot });
	});
	await page.reload();
	await expect(
		page.getByText(/Reading|Loading|Checking/),
		"Devices should explain the loading state",
	).toBeVisible({ timeout: 1000 });
	await page.unroute("**/api/v1/devices");
	await page.route("**/api/v1/devices", (route) => route.abort());
	await page.reload();
	await expect(
		page.getByRole("alert"),
		"An unreachable API should stay recoverable",
	).toContainText("Could not load devices", { timeout: 3000 });
	await page.unroute("**/api/v1/devices");
	await page.route("**/api/v1/devices", (route) =>
		route.fulfill({
			json: {
				status: "stale",
				updatedAt: "2026-12-13T18:00:00Z",
				accountLinking: false,
				connectionMethod: "token",
				entities: [
					{
						id: "id-kitchen-lights",
						name: "Kitchen lights",
						value: "on",
						group: "Lights",
						camera: false,
						native: false,
					},
					{
						id: "id-hallway",
						name: "Hallway",
						value: "unavailable",
						group: "Lights",
						camera: false,
						native: false,
					},
				],
			},
		}),
	);
	// Act
	await page.reload();
	const devices = page.getByRole("region", { name: "Devices" });
	// Assert
	await expect(
		devices.getByText("Sync failed · data may be stale"),
		"The stale warning should stay visible",
	).toBeVisible({ timeout: 3000 });
	await expect(
		devices.getByRole("button", { name: "Try again" }),
		"The stale banner should offer Try again",
	).toBeVisible();
	await expect(
		devices.getByRole("link", { name: "Open Settings" }),
		"The stale banner should offer Open Settings",
	).toBeVisible();
	await expect(
		devices.getByText("Kitchen lights"),
		"The last good states should stay visible",
	).toBeVisible();
	await expect(
		devices.locator("[data-unavailable]"),
		"Unavailable entities should stay dashed while stale",
	).toHaveCount(1);
});

for (const viewport of VIEWPORTS) {
	test(`Devices fits ${viewport.name} without horizontal overflow`, async ({
		page,
	}) => {
		// Arrange
		await linkSample(page);
		await page.setViewportSize({
			width: viewport.width,
			height: viewport.height,
		});
		// Act
		await page.goto("/#devices");
		await expect(
			page.getByRole("heading", { level: 1, name: "Devices" }),
			"Devices should load before the overflow check",
		).toBeVisible({ timeout: 3000 });
		// Assert
		await expectNoHorizontalOverflow(page, `Devices at ${viewport.name}`);
	});
}

test("phone Devices keeps a readable single-column layout", async ({
	page,
}) => {
	// Arrange
	await linkSample(page);
	await page.setViewportSize({ width: 430, height: 932 });
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	await expect(
		devices.locator("[data-entity-card]").first(),
		"Phone Devices should show entity cards before measuring columns",
	).toBeVisible({ timeout: 3000 });
	// Act
	const columns = await devices
		.locator("[data-entity-grid]")
		.evaluate((grid) => {
			return getComputedStyle(grid).gridTemplateColumns.split(" ").length;
		});
	const cardBox = await devices
		.locator("[data-entity-card]")
		.first()
		.boundingBox();
	const nameLines = await devices
		.locator("[data-entity-card]")
		.first()
		.evaluate((card) => {
			const title = card.querySelector("strong");
			return title ? title.getClientRects().length : 0;
		});
	// Assert
	expect(columns, "Phone Devices should stack entity cards in one column").toBe(
		1,
	);
	expect(
		cardBox?.width ?? 0,
		"Phone entity cards should stay wide enough to read comfortably",
	).toBeGreaterThanOrEqual(280);
	expect(
		nameLines,
		"Phone entity names should not wrap into stacked fragments",
	).toBeLessThanOrEqual(2);
	await expectNoHorizontalOverflow(page, "Phone Devices");
});

for (const mode of ["light", "dark"] as const) {
	test(`Devices passes axe in ${mode} mode`, async ({ page }) => {
		// Arrange
		await linkSample(page);
		await page.setViewportSize({ width: 1280, height: 800 });
		await seedTheme(page, mode);
		// Act
		await page.goto("/#devices");
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode before the Devices scan`,
		).toHaveAttribute("data-theme", mode);
		await expect(
			page.getByRole("heading", { level: 1, name: "Devices" }),
			"Devices should finish rendering before the axe scan",
		).toBeVisible({ timeout: 3000 });
		await expect(
			page.getByText("Kitchen lights"),
			"Synthetic device states should finish loading before the axe scan",
		).toBeVisible();
		const devices = await new AxeBuilder({ page }).analyze();
		// Assert
		expect(
			devices.violations,
			`Devices should pass axe checks in ${mode} mode`,
		).toEqual([]);
	});
}

test("Devices search and category fields use visible HosField borders", async ({
	page,
}) => {
	// Arrange
	await linkSample(page);
	await page.setViewportSize({ width: 1600, height: 1000 });
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	const search = devices.getByRole("searchbox", { name: "Filter entities" });
	const category = devices.getByRole("combobox", { name: "Entity category" });
	await expect(
		search,
		"Devices should finish loading before measuring field styles",
	).toBeVisible({ timeout: 3000 });
	// Act
	const searchStyle = await search.evaluate((field) => {
		const style = getComputedStyle(field);
		return {
			borderTopWidth: style.borderTopWidth,
			borderTopColor: style.borderTopColor,
			fontFamily: style.fontFamily,
			height: field.getBoundingClientRect().height,
		};
	});
	const categoryStyle = await category.evaluate((field) => {
		const style = getComputedStyle(field);
		return {
			borderTopWidth: style.borderTopWidth,
			borderTopColor: style.borderTopColor,
			fontFamily: style.fontFamily,
			height: field.getBoundingClientRect().height,
			borderRadius: style.borderRadius,
		};
	});
	const searchBox = await search.boundingBox();
	const categoryBox = await category.boundingBox();
	// Assert
	expect(
		Number.parseFloat(searchStyle.borderTopWidth),
		"The search field should keep a visible resting border",
	).toBeGreaterThan(0);
	expect(
		searchStyle.borderTopColor,
		"The search field border should not be transparent",
	).not.toMatch(/transparent|rgba\(0,\s*0,\s*0,\s*0\)/);
	expect(
		Number.parseFloat(categoryStyle.borderTopWidth),
		"The category select should keep a visible resting border",
	).toBeGreaterThan(0);
	expect(
		categoryStyle.borderTopColor,
		"The category select border should not be transparent",
	).not.toMatch(/transparent|rgba\(0,\s*0,\s*0,\s*0\)/);
	expect(
		categoryStyle.height,
		"The category select should meet the 44 px field height",
	).toBeGreaterThanOrEqual(44);
	expect(
		categoryStyle.fontFamily.toLowerCase(),
		"The category select should use the body font instead of the system UI font",
	).toMatch(/figtree|hos-font-body|sans-serif/);
	expect(
		Number.parseFloat(categoryStyle.borderRadius),
		"The category select should use the shared field radius",
	).toBeGreaterThan(0);
	expect(
		Math.abs((searchBox?.height ?? 0) - (categoryBox?.height ?? 0)),
		"Search and category fields should share the same height",
	).toBeLessThanOrEqual(1);
	expect(
		Math.abs((searchBox?.y ?? 0) - (categoryBox?.y ?? 0)),
		"Desktop Filter and Category should sit on one aligned row",
	).toBeLessThanOrEqual(2);
});

test("phone Devices chips wrap or scroll in one row without page overflow", async ({
	page,
}) => {
	// Arrange
	await linkSample(page);
	await page.setViewportSize({ width: 430, height: 932 });
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	await expect(
		devices.getByRole("button", { name: "All", exact: true }),
		"Phone Devices should show category chips before measuring layout",
	).toBeVisible({ timeout: 3000 });
	// Act
	const layout = await devices.locator(".chips").evaluate((chips) => {
		const style = getComputedStyle(chips);
		const buttons = [...chips.querySelectorAll("button")];
		const tops = buttons.map((button) =>
			Math.round(button.getBoundingClientRect().top),
		);
		return {
			display: style.display,
			columns: style.gridTemplateColumns,
			overflowX: style.overflowX,
			uniqueTops: new Set(tops).size,
			chipCount: buttons.length,
		};
	});
	// Assert
	expect(
		layout.display === "flex" ||
			layout.overflowX === "auto" ||
			layout.overflowX === "scroll",
		"Phone chips should wrap or scroll instead of using a two-column grid",
	).toBe(true);
	expect(
		layout.columns === "none" || layout.columns.split(" ").length !== 2,
		"Phone chips should not stay in a two-column grid",
	).toBe(true);
	await expectNoHorizontalOverflow(page, "Phone Devices chips");
});

function parseRgb(value: string) {
	const channels = value.match(/[\d.]+/g)?.map(Number) ?? [];
	return {
		r: channels[0] ?? 0,
		g: channels[1] ?? 0,
		b: channels[2] ?? 0,
		a: channels[3] ?? 1,
	};
}

function relativeLuminance(color: { r: number; g: number; b: number }) {
	const channel = (value: number) => {
		const scaled = value / 255;
		return scaled <= 0.04045
			? scaled / 12.92
			: ((scaled + 0.055) / 1.055) ** 2.4;
	};
	return (
		0.2126 * channel(color.r) +
		0.7152 * channel(color.g) +
		0.0722 * channel(color.b)
	);
}

function contrastRatio(
	foreground: { r: number; g: number; b: number },
	background: { r: number; g: number; b: number },
) {
	const lighter = Math.max(
		relativeLuminance(foreground),
		relativeLuminance(background),
	);
	const darker = Math.min(
		relativeLuminance(foreground),
		relativeLuminance(background),
	);
	return (lighter + 0.05) / (darker + 0.05);
}

for (const mode of ["light", "dark"] as const) {
	test(`Devices search placeholder meets 4.5:1 contrast in ${mode} mode`, async ({
		page,
	}) => {
		// Arrange
		await linkSample(page);
		await seedTheme(page, mode);
		await page.goto("/#devices");
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode before measuring placeholders`,
		).toHaveAttribute("data-theme", mode);
		const search = page.getByRole("searchbox", { name: "Filter entities" });
		await expect(
			search,
			"Devices should finish loading before measuring placeholder contrast",
		).toBeVisible({ timeout: 3000 });
		// Act
		const colors = await search.evaluate((field) => {
			const style = getComputedStyle(field);
			const placeholder = getComputedStyle(field, "::placeholder");
			return {
				placeholder: placeholder.color,
				background: style.backgroundColor,
			};
		});
		const ratio = contrastRatio(
			parseRgb(colors.placeholder),
			parseRgb(colors.background),
		);
		// Assert
		expect(
			ratio,
			`The ${mode} search placeholder should meet 4.5:1 against the field background`,
		).toBeGreaterThanOrEqual(4.5);
	});
}

test("Devices header restores Connecting and Disconnected status", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/devices", (route) =>
		route.fulfill({
			json: {
				status: "connecting",
				updatedAt: null,
				accountLinking: false,
				connectionMethod: "token",
				entities: [],
			},
		}),
	);
	// Act
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	// Assert
	await expect(
		devices.getByText("Connecting", { exact: true }),
		"The Devices header should restore the Connecting status",
	).toBeVisible({ timeout: 3000 });
	await page.unroute("**/api/v1/devices");
	await page.route("**/api/v1/devices", (route) =>
		route.fulfill({
			json: {
				status: "disconnected",
				updatedAt: null,
				accountLinking: false,
				connectionMethod: "none",
				entities: [],
			},
		}),
	);
	await page.reload();
	await expect(
		devices.getByText("Disconnected", { exact: true }),
		"The Devices header should restore the Disconnected status",
	).toBeVisible({ timeout: 3000 });
});

test("phone Devices header keeps Manage connection flush with the status text", async ({
	page,
}) => {
	// Arrange
	await linkSample(page);
	await page.setViewportSize({ width: 430, height: 932 });
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	const status = devices.locator(".connection strong");
	const manage = devices.getByRole("link", { name: "Manage connection" });
	await expect(
		manage,
		"Phone Devices should show the connection line before measuring alignment",
	).toBeVisible({ timeout: 3000 });
	// Act
	const statusBox = await status.boundingBox();
	const manageTextX = await manage.evaluate((link) => {
		const style = getComputedStyle(link);
		return (
			link.getBoundingClientRect().x + Number.parseFloat(style.paddingLeft)
		);
	});
	// Assert
	expect(
		Math.abs((statusBox?.x ?? 0) - manageTextX),
		"Manage connection should sit flush left with the connection status",
	).toBeLessThanOrEqual(2);
});

test("Devices entity names use normal letter-spacing", async ({ page }) => {
	// Arrange
	await linkSample(page);
	await page.goto("/#devices");
	const name = page
		.getByRole("region", { name: "Devices" })
		.locator("[data-entity-card] strong")
		.first();
	await expect(
		name,
		"Devices should finish loading before measuring entity names",
	).toBeVisible({ timeout: 3000 });
	// Act
	const spacing = await name.evaluate(
		(title) => getComputedStyle(title).letterSpacing,
	);
	// Assert
	expect(
		spacing === "normal" || Number.parseFloat(spacing) === 0,
		"Entity names should use normal letter-spacing in the body font",
	).toBe(true);
});

test("Devices favorite stars change shape and accessible name", async ({
	page,
}) => {
	// Arrange
	await linkSample(page);
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	const favorite = devices.getByRole("button", {
		name: "Favorite Kitchen lights",
	});
	await expect(
		favorite,
		"Devices should finish loading before starring an entity",
	).toBeVisible({ timeout: 3000 });
	const outlineMask = await favorite.locator("hos-icon").evaluate((icon) => {
		const glyph = icon.querySelector(".glyph") ?? icon;
		return (
			getComputedStyle(glyph).maskImage ||
			getComputedStyle(glyph).webkitMaskImage
		);
	});
	// Act
	await favorite.click();
	const unfavorite = devices.getByRole("button", {
		name: "Unfavorite Kitchen lights",
	});
	// Assert
	await expect(
		unfavorite,
		"A starred entity should offer Unfavorite with aria-pressed",
	).toHaveAttribute("aria-pressed", "true");
	const filledMask = await unfavorite.locator("hos-icon").evaluate((icon) => {
		const glyph = icon.querySelector(".glyph") ?? icon;
		return (
			getComputedStyle(glyph).maskImage ||
			getComputedStyle(glyph).webkitMaskImage
		);
	});
	expect(
		filledMask,
		"A favourited star should use a different icon shape than the outline star",
	).not.toBe(outlineMask);
	expect(
		filledMask,
		"A favourited star should load the filled star icon",
	).toMatch(/star-filled/);
});

test("Devices interactive controls meet the 44 pixel touch target", async ({
	page,
}) => {
	// Arrange
	await linkSample(page);
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });
	await expect(
		devices.getByText("Kitchen lights"),
		"Devices should finish loading before measuring touch targets",
	).toBeVisible({ timeout: 3000 });
	// Act
	const controls = devices.locator(
		"button, a, input, select, summary, [role='button']",
	);
	const count = await controls.count();
	// Assert
	expect(count, "Devices should expose interactive controls").toBeGreaterThan(
		0,
	);
	for (let index = 0; index < count; index += 1) {
		const control = controls.nth(index);
		if (!(await control.isVisible())) continue;
		const name =
			(await control.getAttribute("aria-label")) ||
			(await control.getAttribute("name")) ||
			(await control.textContent()) ||
			`devices control ${index + 1}`;
		await expectTouchTarget(control, name.replace(/\s+/g, " ").trim());
	}
	await mockDevices(page, disconnectedSnapshot);
	await page.goto("/#devices");
	await page.reload();
	const settings = devices.getByRole("link", { name: "Open Settings" });
	await expect(
		settings,
		"Disconnected Devices should keep one Settings action",
	).toBeVisible({ timeout: 3000 });
	await expectTouchTarget(settings, "Disconnected Open Settings");
	await page.unroute("**/api/v1/devices");
	await page.route("**/api/v1/devices", (route) =>
		route.fulfill({
			json: {
				status: "stale",
				updatedAt: "2026-12-13T18:00:00Z",
				accountLinking: false,
				connectionMethod: "token",
				entities: [
					{
						id: "id-kitchen-lights",
						name: "Kitchen lights",
						value: "on",
						group: "Lights",
						camera: false,
						native: false,
					},
				],
			},
		}),
	);
	await page.reload();
	const staleSettings = devices.getByRole("link", { name: "Open Settings" });
	await expect(
		staleSettings,
		"The stale banner should keep a Settings action",
	).toBeVisible({ timeout: 3000 });
	await expectTouchTarget(staleSettings, "Stale Open Settings");
});

test("a saved connection that cannot be read asks to be connected again", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/devices", (route) =>
		route.fulfill({
			json: {
				status: "relink",
				updatedAt: null,
				accountLinking: false,
				connectionMethod: "token",
				entities: [],
			},
		}),
	);

	// Act
	await page.goto("/#devices");
	const devices = page.getByRole("region", { name: "Devices" });

	// Assert
	await expect(
		devices.getByText("HomeOS can no longer read the saved connection"),
		"The reason and the fix should be on screen",
	).toBeVisible();
	await expect(
		devices.getByRole("link", { name: "Connect Home Assistant again" }),
		"The fix is one step away",
	).toHaveAttribute("href", "#settings/home-assistant");
	await expect(
		devices.getByRole("button", { name: "Try again" }),
		"Retrying cannot recover a lost key",
	).toHaveCount(0);
	await expect(
		devices.getByText("Home Assistant connected using a manual token"),
		"An unreadable connection should not be called connected",
	).toHaveCount(0);
});

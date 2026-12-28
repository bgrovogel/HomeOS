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
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
		`${label} should not overflow horizontally`,
	).toBe(true);
}

test("Overview uses the Direction D Today layout and keeps camera and import controls", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 1600, height: 1000 });
	// Act
	await page.goto("/#overview");
	// Assert
	await expect(
		page.getByRole("heading", { level: 1, name: "Today" }),
		"Overview should present the Direction D Today heading",
	).toBeVisible();
	await expect(
		page.getByRole("article", { name: "Calendar" }),
		"The family calendar panel should stay on Overview",
	).toBeVisible();
	await page.getByText("Display settings", { exact: true }).click();
	await expect(
		page.getByLabel("Show Import preview on Overview"),
		"Import preview should remain reachable from the Overview panel switch",
	).toBeVisible();
	await expect(
		page.getByRole("article", { name: "Import preview" }),
		"The developer import preview should stay off the default Overview until it is switched on",
	).toBeHidden();
	await expect(
		page.getByRole("article", { name: "Calendar" }),
		"The family calendar should remain the primary Overview panel",
	).toBeVisible();
});

test("Calendar shows Direction D week tools, person chips and event cards", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 1600, height: 1000 });
	await page.goto("/#calendar");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	// Act
	await expect(
		calendar.getByRole("heading", { level: 1, name: "Family calendar" }),
		"Calendar should keep its primary heading",
	).toBeVisible();
	// Assert
	await expect(
		calendar.getByLabel("Go to date"),
		"Calendar should offer a Go to date field",
	).toBeVisible();
	await expect(
		calendar.getByRole("group", { name: "Show people" }),
		"Calendar should filter people with Direction D chips",
	).toBeVisible();
	await expect(
		calendar.getByRole("button", { name: "Week", exact: true }),
		"Week view should stay available",
	).toBeVisible();
	await expect(
		calendar.locator("[data-date]"),
		"Week view should render seven day columns",
	).toHaveCount(7);
	await expect(
		calendar.locator(".entry[data-person]").first(),
		"Event cards should colour by person slot rather than a profile name",
	).toBeVisible();
});

test("three or more profiles render distinct person-slot colours", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#calendar");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	await expect(
		calendar.getByText("Holiday", { exact: true }),
		"The sample calendar should finish loading before colour checks",
	).toBeVisible();
	// Act
	const colours = await calendar
		.locator(".entry[data-person]")
		.evaluateAll((entries) =>
			entries.map((entry) => {
				const style = getComputedStyle(entry);
				return {
					slot: entry.getAttribute("data-person"),
					background: style.backgroundColor,
					color: style.color,
				};
			}),
		);
	const uniqueSlots = new Set(colours.map((entry) => entry.slot));
	const uniqueBackgrounds = new Set(colours.map((entry) => entry.background));
	// Assert
	expect(
		uniqueSlots.size,
		"Sample events for three or more profiles should use distinct person slots",
	).toBeGreaterThanOrEqual(3);
	expect(
		uniqueBackgrounds.size,
		"Distinct person slots should paint distinct event backgrounds",
	).toBeGreaterThanOrEqual(3);
});

for (const viewport of VIEWPORTS) {
	test(`Overview and Calendar fit ${viewport.name} without horizontal overflow`, async ({
		page,
	}) => {
		// Arrange
		await page.setViewportSize({
			width: viewport.width,
			height: viewport.height,
		});
		// Act
		await page.goto("/#overview");
		await expect(
			page.getByRole("heading", { level: 1, name: "Today" }),
			"Overview should load before the overflow check",
		).toBeVisible();
		await expectNoHorizontalOverflow(page, `Overview at ${viewport.name}`);
		await page.goto("/#calendar");
		await expect(
			page.getByRole("region", { name: "Family calendar" }),
			"Calendar should load before the overflow check",
		).toBeVisible();
		// Assert
		await expectNoHorizontalOverflow(page, `Calendar at ${viewport.name}`);
	});
}

for (const mode of ["light", "dark"] as const) {
	test(`Overview and Calendar pass axe in ${mode} mode`, async ({ page }) => {
		// Arrange
		await page.setViewportSize({ width: 1280, height: 800 });
		await seedTheme(page, mode);
		// Act
		await page.goto("/#overview");
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode before the Overview scan`,
		).toHaveAttribute("data-theme", mode);
		await expect(
			page.getByRole("heading", { level: 1 }),
			"Overview should render before its scan",
		).toBeVisible();
		const overview = await new AxeBuilder({ page }).analyze();
		await page.goto("/#calendar");
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode before the Calendar scan`,
		).toHaveAttribute("data-theme", mode);
		await expect(
			page.getByRole("heading", { level: 1, name: "Calendar" }),
			"Calendar should render before its scan",
		).toBeVisible();
		const calendar = await new AxeBuilder({ page }).analyze();
		// Assert
		expect(
			overview.violations,
			`Overview should pass axe checks in ${mode} mode`,
		).toEqual([]);
		expect(
			calendar.violations,
			`Calendar should pass axe checks in ${mode} mode`,
		).toEqual([]);
	});
}

test("phone Month view keeps a readable single-column list", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 430, height: 932 });
	await page.goto("/#calendar");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	// Act
	await calendar.getByRole("button", { name: "Month", exact: true }).click();
	await expect(
		calendar.locator(".month [data-date]"),
		"Phone Month view should still render six full weeks",
	).toHaveCount(42);
	const dayCell = calendar.locator(".month [data-date]").first();
	const lesson = calendar.getByRole("button", { name: /Edit Lesson/ });
	await expect(
		lesson,
		"Phone Month view should keep event cards readable",
	).toBeVisible();
	const dayBox = await dayCell.boundingBox();
	const lessonBox = await lesson.boundingBox();
	const titleLines = await lesson.evaluate((entry) => {
		const title = entry.querySelector("b");
		return title ? title.getClientRects().length : 0;
	});
	const columns = await calendar.locator(".month").evaluate((month) => {
		return getComputedStyle(month).gridTemplateColumns.split(" ").length;
	});
	// Assert
	expect(
		await page.evaluate(
			() =>
				document.documentElement.scrollWidth <=
				document.documentElement.clientWidth,
		),
		"Phone Month view should not overflow horizontally",
	).toBe(true);
	expect(
		columns,
		"Phone Month view should render as a single-column list",
	).toBe(1);
	expect(
		dayBox?.width ?? 0,
		"Phone Month day cells should stay wide enough to read comfortably",
	).toBeGreaterThanOrEqual(280);
	expect(
		lessonBox?.width ?? 0,
		"Phone Month event cards should not be squeezed into narrow columns",
	).toBeGreaterThanOrEqual(280);
	expect(
		titleLines,
		"Phone Month event titles should not wrap into stacked fragments",
	).toBe(1);
});

for (const viewport of [
	{ name: "wall", width: 1280, height: 800 },
	{ name: "desktop", width: 1600, height: 1000 },
] as const) {
	test(`${viewport.name} Month view keeps a seven-column grid`, async ({
		page,
	}) => {
		// Arrange
		await page.setViewportSize({
			width: viewport.width,
			height: viewport.height,
		});
		await page.goto("/#calendar");
		const calendar = page.getByRole("region", { name: "Family calendar" });
		// Act
		await calendar.getByRole("button", { name: "Month", exact: true }).click();
		const columns = await calendar.locator(".month").evaluate((month) => {
			return getComputedStyle(month).gridTemplateColumns.split(" ").length;
		});
		// Assert
		expect(
			columns,
			`${viewport.name} Month view should keep its seven-column grid`,
		).toBe(7);
		await expect(
			calendar.locator(".month [data-date]"),
			`${viewport.name} Month view should still render six full weeks`,
		).toHaveCount(42);
	});
}

test("Calendar dialog controls meet the 44 pixel touch target", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/#calendar");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	// Act
	await calendar.getByRole("button", { name: "New event" }).click();
	const dialog = page.getByRole("dialog");
	await expect(
		dialog.getByRole("heading", { name: "New event" }),
		"The new event dialog should open",
	).toBeVisible();
	const controls = dialog.locator("button, input, select, textarea");
	const count = await controls.count();
	// Assert
	expect(count, "The event dialog should expose form controls").toBeGreaterThan(
		0,
	);
	for (let index = 0; index < count; index += 1) {
		const control = controls.nth(index);
		if (!(await control.isVisible())) continue;
		const name =
			(await control.getAttribute("aria-label")) ||
			(await control.getAttribute("name")) ||
			(await control.textContent()) ||
			`dialog control ${index + 1}`;
		await expectTouchTarget(control, name.replace(/\s+/g, " ").trim());
	}
});

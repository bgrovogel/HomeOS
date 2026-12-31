import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { routes } from "../src/shared/shell/dashboard-routes";
import { expect, test } from "./fixtures";

const VIEWPORTS = [
	{ name: "wall", width: 1280, height: 800 },
	{ name: "desktop", width: 1600, height: 1000 },
	{ name: "phone", width: 430, height: 932 },
] as const;

async function openOverview(page: Page) {
	await page.goto("/#overview");
	await expect(
		page.getByRole("heading", { level: 1, name: "Today" }),
		"Overview should keep its primary heading inside the new shell",
	).toBeVisible();
}

async function dashboardNavigation(page: Page) {
	return page.getByRole("navigation", { name: "Dashboard" });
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

async function expectDialogTouchTargets(dialog: Locator, heading: string) {
	const controls = dialog.locator("a, button");
	const count = await controls.count();
	expect(
		count,
		`${heading} should expose interactive controls`,
	).toBeGreaterThan(0);
	for (let index = 0; index < count; index += 1) {
		const control = controls.nth(index);
		if (!(await control.isVisible())) continue;
		const name =
			(await control.getAttribute("aria-label")) ||
			(await control.textContent()) ||
			`${heading} control ${index + 1}`;
		await expectTouchTarget(control, name.replace(/\s+/g, " ").trim());
	}
}

function channelAverage(color: string) {
	const channels = color.match(/\d+/g)?.slice(0, 3).map(Number) ?? [];
	const red = channels[0];
	const green = channels[1];
	const blue = channels[2];
	if (red === undefined || green === undefined || blue === undefined)
		return 255;
	return (red + green + blue) / 3;
}

test.describe("Direction D application shell", () => {
	test("shows the wall rail, home-control strip and quick add at 1280×800", async ({
		page,
	}) => {
		// Arrange
		await page.setViewportSize({ width: 1280, height: 800 });
		// Act
		await openOverview(page);
		const navigation = await dashboardNavigation(page);
		// Assert
		await expect(
			page.locator("[data-shell-layout]"),
			"The wall viewport should use the icon rail layout",
		).toHaveAttribute("data-shell-layout", "wall");
		await expect(
			navigation.getByRole("link", { name: "Calendar", exact: true }),
			"The wall rail should keep every existing dashboard destination",
		).toBeVisible();
		await expect(
			page.getByRole("group", { name: "Home control" }),
			"Home control should stay one tap away on the wall",
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Add", exact: true }),
			"The wall shell should keep a quick-add trigger",
		).toBeVisible();
		await expect(
			page.getByRole("region", { name: "This display" }),
			"The wall rail should show the active profile for this display",
		).toBeVisible();
		await expect(
			page.getByRole("navigation", { name: "Dashboard tabs" }),
			"The phone tab bar should stay hidden on the wall",
		).toBeHidden();
	});

	test("shows the grouped desktop sidebar at 1600×1000", async ({ page }) => {
		// Arrange
		await page.setViewportSize({ width: 1600, height: 1000 });
		// Act
		await openOverview(page);
		// Assert
		await expect(
			page.locator("[data-shell-layout]"),
			"The desktop viewport should use the grouped sidebar layout",
		).toHaveAttribute("data-shell-layout", "desktop");
		await expect(
			page.getByRole("heading", { name: "Family", exact: true }),
			"Desktop navigation should show the Family group",
		).toBeVisible();
		await expect(
			page.getByRole("heading", { name: "Home", exact: true }),
			"Desktop navigation should show the Home group",
		).toBeVisible();
		await expect(
			page.getByRole("heading", { name: "System", exact: true }),
			"Desktop navigation should show the System group",
		).toBeVisible();
		await expect(
			(await dashboardNavigation(page)).getByRole("link", {
				name: "Settings",
				exact: true,
			}),
			"Desktop navigation should keep Settings reachable",
		).toBeVisible();
		await expect(
			page.getByRole("region", { name: "This display" }),
			"The desktop sidebar should show the active profile for this display",
		).toBeVisible();
	});

	test("shows the phone tab bar and More access at 430×932 without overflow", async ({
		page,
	}) => {
		// Arrange
		await page.setViewportSize({ width: 430, height: 932 });
		// Act
		await openOverview(page);
		const tabs = page.getByRole("navigation", { name: "Dashboard tabs" });
		// Assert
		await expect(
			page.locator("[data-shell-layout]"),
			"The phone viewport should use the tab bar layout",
		).toHaveAttribute("data-shell-layout", "phone");
		await expect(
			tabs.getByRole("link", { name: "Overview", exact: true }),
			"Phone tabs should keep Overview",
		).toBeVisible();
		await expect(
			tabs.getByRole("button", { name: "More", exact: true }),
			"Phone tabs should expose More for the remaining routes",
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "This display" }),
			"Phone layout should keep the display account reachable",
		).toBeVisible();
		await tabs.getByRole("button", { name: "More", exact: true }).click();
		await expect(
			page.getByRole("dialog", { name: "More" }),
			"More should open a dialog of remaining destinations",
		).toBeVisible();
		const settingsLink = page
			.getByRole("dialog", { name: "More" })
			.getByRole("link", {
				name: "Settings",
				exact: true,
			});
		await expect(
			settingsLink,
			"More should keep Settings reachable on a phone",
		).toBeVisible();
		expect(
			await settingsLink.evaluate(
				(link) => getComputedStyle(link).textDecorationLine,
			),
			"More dialog links should use the shell link style",
		).toBe("none");
		await expect(
			page.getByRole("dialog", { name: "More" }).getByRole("button", {
				name: "This display",
			}),
			"More should keep the display account reachable on a phone",
		).toBeVisible();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
			"The phone shell should not overflow horizontally at 430 px",
		).toBe(true);
	});

	// Named for the 3D house so it runs with the other WebGL tests, which get the runner to themselves.
	test("keeps home control and every route reachable after opening the 3D house", async ({
		page,
	}) => {
		// Arrange
		await page.setViewportSize({ width: 1280, height: 800 });
		await openOverview(page);
		const navigation = await dashboardNavigation(page);
		// Act
		await page.getByRole("button", { name: "Scenes", exact: true }).click();
		// Assert
		await expect(
			page.getByRole("dialog", { name: "Scenes" }),
			"The scene pill should open one-tap simulated scenes",
		).toBeVisible();
		await page.getByRole("button", { name: "Apply evening scene" }).click();
		await expect(
			page,
			"Applying a scene should open the simulated 3D house",
		).toHaveURL(/#house$/);
		await expect(
			page.getByTestId("lit-count"),
			"The evening scene should light the simulated evening rooms",
		).toHaveText("6 of 19 lights on");
		for (const route of routes) {
			await expect(
				navigation.getByRole("link", { name: route.label, exact: true }),
				`${route.label} should remain in dashboard navigation`,
			).toBeVisible();
		}
		await navigation
			.getByRole("link", { name: "Cameras", exact: true })
			.click();
		await expect(
			page.getByRole("heading", { level: 1 }),
			"Cameras should still open from the shell",
		).toBeVisible();
		await expect(
			page.getByRole("group", { name: "Home control" }),
			"Home control should remain available on Cameras",
		).toBeVisible();
	});

	test("switches the display profile and toggles light or dark mode", async ({
		page,
	}) => {
		// Arrange
		await page.setViewportSize({ width: 1600, height: 1000 });
		await openOverview(page);
		await page.getByText("Display settings", { exact: true }).click();
		await page.getByLabel("Theme", { exact: true }).selectOption("light");
		const account = page.getByRole("region", { name: "This display" });
		// Act
		await account.getByRole("button", { name: "Switch profile" }).click();
		await page
			.getByRole("dialog", { name: "Switch profile" })
			.getByRole("button", { name: "Sam", exact: true })
			.click();
		await account.getByRole("button", { name: "Switch to dark" }).click();
		// Assert
		await expect(
			account.getByText("Sam", { exact: true }),
			"The display account should show the newly selected profile",
		).toBeVisible();
		await expect(
			page.locator("html"),
			"The account theme toggle should apply dark mode",
		).toHaveAttribute("data-theme", "dark");
		await account.getByRole("link", { name: "Appearance settings" }).click();
		await expect(
			page.getByText("Display settings", { exact: true }),
			"Appearance settings should open the existing Display controls",
		).toBeVisible();
	});

	test("keeps the current route when Skip to content focuses main", async ({
		page,
	}) => {
		// Arrange
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto("/#calendar");
		await expect(
			page.getByRole("heading", { level: 1 }),
			"Calendar should open before the skip link is used",
		).toBeVisible();
		const skip = page.getByRole("link", { name: "Skip to content" });
		// Act
		await skip.focus();
		await page.keyboard.press("Enter");
		// Assert
		await expect(
			page,
			"Skip to content should keep the Calendar route",
		).toHaveURL(/#calendar$/);
		expect(
			await page.evaluate(() => document.activeElement?.id),
			"Skip to content should move focus to the main landmark",
		).toBe("dashboard-main");
	});

	test("opens quick add and keeps Ask HomeOS available", async ({ page }) => {
		// Arrange
		await page.setViewportSize({ width: 1280, height: 800 });
		await openOverview(page);
		// Act
		await page.getByRole("button", { name: "Add", exact: true }).click();
		// Assert
		const menu = page.getByRole("dialog", { name: "Quick add" });
		await expect(menu, "Add should open the quick-add dialog").toBeVisible();
		await expect(
			menu.getByRole("link", { name: "New event" }),
			"Quick add should keep a path to Calendar",
		).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(menu, "Escape should close the quick-add dialog").toBeHidden();
		await expect(
			page.getByRole("button", { name: "Ask HomeOS" }),
			"Ask HomeOS should remain available from the shell",
		).toBeVisible();
	});
});

test.describe("shell accessibility", () => {
	for (const viewport of VIEWPORTS) {
		test(`meets touch, name and overflow checks on the ${viewport.name} shell`, async ({
			page,
		}) => {
			// Arrange
			await page.setViewportSize({
				width: viewport.width,
				height: viewport.height,
			});
			await openOverview(page);
			// Act
			const add = page.getByRole("button", { name: "Add", exact: true });
			await expectTouchTarget(add, "The Add control");
			if (viewport.name === "phone") {
				await expectTouchTarget(
					page.getByRole("button", { name: "This display" }),
					"The phone This display control",
				);
			}
			await add.click();
			const quickAdd = page.getByRole("dialog", { name: "Quick add" });
			await expect(
				quickAdd,
				"Add should open the quick-add dialog for the touch check",
			).toBeVisible();
			await expectDialogTouchTargets(quickAdd, "Quick add");
			await page.keyboard.press("Escape");
			await expect(
				quickAdd,
				"Escape should close Quick add before the next dialog check",
			).toBeHidden();
			await page.getByRole("button", { name: "Scenes", exact: true }).click();
			const scenes = page.getByRole("dialog", { name: "Scenes" });
			await expect(
				scenes,
				"Scenes should open for the touch check",
			).toBeVisible();
			await expectDialogTouchTargets(scenes, "Scenes");
			await page.keyboard.press("Escape");
			await expect(
				scenes,
				"Escape should close Scenes before the next dialog check",
			).toBeHidden();
			await page.getByRole("button", { name: /Climate/ }).click();
			const climate = page.getByRole("dialog", { name: "Climate" });
			await expect(
				climate,
				"Climate should open for the touch check",
			).toBeVisible();
			await expectDialogTouchTargets(climate, "Climate");
			await page.keyboard.press("Escape");
			await expect(
				climate,
				"Escape should close Climate before the next dialog check",
			).toBeHidden();
			await page.getByRole("button", { name: "Media", exact: true }).click();
			const media = page.getByRole("dialog", { name: "Media" });
			await expect(
				media,
				"Media should open for the touch check",
			).toBeVisible();
			await expectDialogTouchTargets(media, "Media");
			await page.keyboard.press("Escape");
			await expect(
				media,
				"Escape should close Media before the next dialog check",
			).toBeHidden();
			await page.getByRole("button", { name: /Security/ }).click();
			const security = page.getByRole("dialog", { name: "Security" });
			await expect(
				security,
				"Security should open for the touch check",
			).toBeVisible();
			await expectDialogTouchTargets(security, "Security");
			await page.keyboard.press("Escape");
			await expect(
				security,
				"Escape should close Security before the next dialog check",
			).toBeHidden();
			if (viewport.name === "phone") {
				await page.getByRole("button", { name: "More", exact: true }).click();
				const more = page.getByRole("dialog", { name: "More" });
				await expect(
					more,
					"More should open for the phone touch check",
				).toBeVisible();
				await expectDialogTouchTargets(more, "More");
				await page.keyboard.press("Escape");
			}
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			);
			const unnamed = await page.evaluate(() => {
				const controls = [
					...document.querySelectorAll<HTMLElement>(
						"homeos-app-shell a, homeos-app-shell button, homeos-app-shell [role='switch']",
					),
				];
				return controls.flatMap((control) => {
					const visible = (control.textContent || "")
						.replace(/\s+/g, " ")
						.trim();
					if (!visible || !/[A-Za-z0-9]/.test(visible)) return [];
					const labelledBy = control.getAttribute("aria-labelledby");
					const labelledText = labelledBy
						? labelledBy
								.split(/\s+/)
								.map((id) => document.getElementById(id)?.textContent ?? "")
								.join(" ")
						: "";
					const name = (
						control.getAttribute("aria-label") ||
						labelledText ||
						visible
					)
						.replace(/\s+/g, " ")
						.trim();
					return name.toLowerCase().includes(visible.toLowerCase())
						? []
						: [`${control.tagName}:${visible}`];
				});
			});
			// Assert
			expect(
				overflow,
				`The ${viewport.name} shell should not overflow horizontally`,
			).toBe(true);
			expect(
				unnamed,
				"Visible control text should be included in the accessible name",
			).toEqual([]);
		});
	}

	test("keeps focus rings and borders in forced colours", async ({ page }) => {
		// Arrange
		await page.emulateMedia({ forcedColors: "active" });
		await page.setViewportSize({ width: 1280, height: 800 });
		await openOverview(page);
		const add = page.getByRole("button", { name: "Add", exact: true });
		// Act
		await add.focus();
		const outline = await add.evaluate((element) => {
			const style = getComputedStyle(element);
			return {
				outlineStyle: style.outlineStyle,
				outlineWidth: style.outlineWidth,
			};
		});
		// Assert
		expect(
			outline.outlineStyle,
			"Forced colours should keep a visible focus outline",
		).not.toBe("none");
		expect(
			Number.parseFloat(outline.outlineWidth),
			"Forced colours should keep a focus outline width",
		).toBeGreaterThan(0);
	});

	for (const mode of ["light", "dark"] as const) {
		for (const route of routes) {
			test(`${route.label} has no axe violations in ${mode} mode`, async ({
				page,
			}) => {
				// The 3D house WebGL page can exceed the default 30 s before a full-document axe scan finishes.
				if (route.id === "house") test.setTimeout(60_000);
				// Arrange
				await page.setViewportSize({ width: 1280, height: 800 });
				await page.addInitScript((preference) => {
					localStorage.setItem(
						"homeos.appearance.v1",
						JSON.stringify({ schemaVersion: 1, mode: preference }),
					);
				}, mode);
				// Act
				await page.goto(`/#${route.id}`);
				await expect(
					page.getByRole("heading", { level: 1 }),
					"Each route should keep one primary heading in the new shell",
				).toHaveCount(1, { timeout: 5000 });
				if (route.id === "house") {
					await expect(
						page.getByRole("heading", { level: 1, name: "3D house" }),
						"The House page should show its primary heading before the full-page axe scan",
					).toBeVisible();
					await expect(
						page.locator("homeos-house[data-ready='true']"),
						"The House page should expose a ready signal before the accessibility scan",
					).toBeVisible();
				}
				if (route.id === "meals") {
					const meals = page.getByRole("region", { name: "Meals" });
					if (
						(await meals
							.getByRole("heading", { name: "Scan bowl" })
							.count()) === 0
					) {
						await meals.getByRole("button", { name: "Add a recipe" }).click();
						await meals.getByLabel("Recipe name").fill("Scan bowl");
						await meals
							.getByRole("textbox", { name: "Ingredients", exact: true })
							.fill("2 cups rice");
						await meals.getByLabel("Instructions").fill("Simmer");
						await meals.getByRole("button", { name: "Save recipe" }).click();
					}
					await expect(
						meals.getByRole("heading", { name: "Scan bowl" }),
						"The Meals axe scan should include a saved recipe",
					).toBeVisible();
				}
				await expect(
					page.getByRole("region", { name: "This display" }),
					"The display account block should finish loading before the accessibility scan",
				).toBeVisible();
				await expect(
					page.locator("html"),
					`The ${mode} axe scan should run with the resolved ${mode} theme`,
				).toHaveAttribute("data-theme", mode);
				const background = await page.evaluate(() => {
					const body = getComputedStyle(document.body).backgroundColor;
					if (body !== "rgba(0, 0, 0, 0)" && body !== "transparent")
						return body;
					return getComputedStyle(document.documentElement).backgroundColor;
				});
				const average = channelAverage(background);
				expect(
					mode === "dark" ? average < 80 : average > 180,
					`The ${mode} axe scan should measure a ${mode} page background`,
				).toBe(true);
				const result = await new AxeBuilder({ page }).analyze();
				// Assert
				expect(
					result.violations,
					`${route.label} should pass axe in ${mode} mode`,
				).toEqual([]);
			});
		}
	}
});

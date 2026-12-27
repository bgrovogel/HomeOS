import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext, Locator, Page } from "@playwright/test";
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
			() =>
				document.documentElement.scrollWidth <=
				document.documentElement.clientWidth,
		),
		`${label} should not overflow horizontally`,
	).toBe(true);
}

async function seedGroceries(request: APIRequestContext) {
	for (let attempt = 0; attempt < 3; attempt += 1) {
		const current = await request.get("/api/v1/household/groceries");
		expect(current.ok(), "The grocery list should be readable").toBe(true);
		const items = (await current.json()) as { name: string; done: boolean }[];
		if (items.some((item) => item.name === "Oats")) return;
		const saved = await request.put("/api/v1/household/groceries", {
			headers: { "If-Match": current.headers().etag ?? "" },
			data: [...items, { name: "Oats", done: false }],
		});
		if (saved.status() === 204) return;
	}
	expect(false, "The sample grocery list should include Oats").toBe(true);
}

test("Meals uses a Direction D week plan beside plan and review cards", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 1600, height: 1000 });
	// Act
	await page.goto("/#meals");
	const meals = page.getByRole("region", { name: "Meals" });
	// Assert
	await expect(
		meals.getByRole("heading", { level: 1, name: "Meals" }),
		"Meals should keep its primary heading",
	).toBeVisible();
	await expect(
		meals.locator("[data-meal-planner]"),
		"Desktop meals should use the two-column planner",
	).toBeVisible();
	await expect(
		meals.getByRole("heading", { name: "Week plan" }),
		"The week plan should be its own card",
	).toBeVisible();
	await expect(
		meals.getByRole("heading", { name: "Plan dinner" }),
		"Plan dinner should sit beside the week",
	).toBeVisible();
	await expect(
		meals.getByRole("heading", { name: "Shopping review" }),
		"Shopping review should sit beside the week",
	).toBeVisible();
	await expect(
		meals.getByRole("heading", { name: "Recipes" }),
		"The cookbook should stay on the meals screen",
	).toBeVisible();
	await expect(
		meals.locator("[data-week-plan] button"),
		"The week plan should keep seven dinner slots",
	).toHaveCount(7);
	await expect(
		meals.getByRole("button", { name: "Previous seven days" }),
		"Week navigation should keep the previous-week control",
	).toBeVisible();
	await expect(
		meals.getByRole("button", { name: "Review shopping list" }),
		"Shopping review should stay one action away",
	).toBeVisible();
});

test("Groceries and lists uses a Direction D add row and action pills", async ({
	page,
	request,
}) => {
	// Arrange
	await seedGroceries(request);
	await page.setViewportSize({ width: 1600, height: 1000 });
	// Act
	await page.goto("/#groceries");
	const lists = page.getByRole("region", { name: "Groceries" });
	// Assert
	await expect(
		lists.getByRole("heading", { level: 1, name: "Groceries & lists" }),
		"The grocery screen should use the Direction D heading",
	).toBeVisible();
	await expect(
		lists.getByPlaceholder("Add an item"),
		"The add row should invite an item inline",
	).toBeVisible();
	await expect(
		lists.getByRole("button", { name: "Add item" }),
		"The primary add action should keep the Add item name",
	).toBeVisible();
	await expect(
		lists.locator("[data-list-card]"),
		"The shared list should sit on one card",
	).toBeVisible();
	for (const name of [
		"Paste items",
		"Hide checked",
		"Clear checked",
		"Undo",
		"Redo",
		"Reload groceries",
	]) {
		await expect(
			lists.getByRole("button", { name, exact: true }),
			`${name} should stay available as an action pill`,
		).toBeVisible();
	}
	await expect(
		lists.getByRole("checkbox", { name: "Purchased Oats" }),
		"Existing grocery rows should stay on the shared list",
	).toBeVisible();
});

for (const viewport of VIEWPORTS) {
	test(`Meals and Lists fit ${viewport.name} without horizontal overflow`, async ({
		page,
		request,
	}) => {
		// Arrange
		await seedGroceries(request);
		await page.setViewportSize({
			width: viewport.width,
			height: viewport.height,
		});
		// Act
		await page.goto("/#meals");
		const meals = page.getByRole("region", { name: "Meals" });
		await expect(
			meals.locator("[data-meal-planner]"),
			"Meals should render the planner before the overflow check",
		).toBeVisible();
		const mealColumns = await meals
			.locator("[data-meal-planner]")
			.evaluate(
				(planner) =>
					getComputedStyle(planner).gridTemplateColumns.split(" ").length,
			);
		await expectNoHorizontalOverflow(page, `Meals at ${viewport.name}`);
		await page.goto("/#groceries");
		const lists = page.getByRole("region", { name: "Groceries" });
		await expect(
			lists.locator("[data-list-card]"),
			"Lists should render the list card before the overflow check",
		).toBeVisible();
		// Assert
		expect(
			mealColumns,
			viewport.name === "phone"
				? "Phone meals should stack the planner in one column"
				: "Desktop and wall meals should keep the week and side cards in two columns",
		).toBe(viewport.name === "phone" ? 1 : 2);
		await expectNoHorizontalOverflow(page, `Lists at ${viewport.name}`);
	});
}

test("phone Meals and Lists keep a readable single-column stack", async ({
	page,
	request,
}) => {
	// Arrange
	await seedGroceries(request);
	await page.setViewportSize({ width: 430, height: 932 });
	await page.goto("/#meals");
	const meals = page.getByRole("region", { name: "Meals" });
	await expect(
		meals.locator("[data-week-plan] button").first(),
		"Phone meals should show dinner slots before measuring the column",
	).toBeVisible();
	// Act
	const mealColumns = await meals
		.locator("[data-meal-planner]")
		.evaluate(
			(planner) =>
				getComputedStyle(planner).gridTemplateColumns.split(" ").length,
		);
	const dayBox = await meals
		.locator("[data-week-plan] button")
		.first()
		.boundingBox();
	const chopped = await page.evaluate(() =>
		[...document.querySelectorAll("h1, h2, h3, p, button, label, li, span")]
			.filter((node) => node instanceof HTMLElement)
			.some((node) => {
				const style = getComputedStyle(node);
				return (
					(style.overflowX === "hidden" || style.overflow === "hidden") &&
					node.scrollWidth > node.clientWidth + 1 &&
					node.clientWidth > 0 &&
					node.clientWidth < 120
				);
			}),
	);
	await page.goto("/#groceries");
	const lists = page.getByRole("region", { name: "Groceries" });
	const cardBox = await lists.locator("[data-list-card]").boundingBox();
	// Assert
	expect(mealColumns, "Phone meals should use one planner column").toBe(1);
	expect(
		dayBox?.width ?? 0,
		"Phone dinner pills should stay wide enough to read",
	).toBeGreaterThanOrEqual(280);
	expect(chopped, "Phone text should not be clipped in a narrow column").toBe(
		false,
	);
	expect(
		cardBox?.width ?? 0,
		"The phone grocery card should use the readable column width",
	).toBeGreaterThanOrEqual(280);
	await expectNoHorizontalOverflow(page, "Phone lists");
});

for (const mode of ["light", "dark"] as const) {
	test(`Meals, recipes and lists pass axe in ${mode} mode`, async ({
		page,
		request,
	}) => {
		// Arrange
		await seedGroceries(request);
		await page.setViewportSize({ width: 1280, height: 800 });
		await seedTheme(page, mode);
		// Act
		await page.goto("/#meals");
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode before the Meals scan`,
		).toHaveAttribute("data-theme", mode);
		await expect(
			page.getByRole("heading", { name: "Week plan" }),
			"Meals should finish rendering before the axe scan",
		).toBeVisible();
		const meals = await new AxeBuilder({ page }).analyze();
		await page.getByRole("button", { name: "Add a recipe" }).click();
		await expect(
			page.getByRole("dialog", { name: "Add a recipe" }),
			"The recipe dialog should open before the axe scan",
		).toBeVisible();
		const recipeDialog = await new AxeBuilder({ page }).analyze();
		await page.goto("/#groceries");
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode before the Lists scan`,
		).toHaveAttribute("data-theme", mode);
		await expect(
			page.getByRole("checkbox", { name: "Purchased Oats" }),
			"The grocery list should finish loading before the axe scan",
		).toBeVisible();
		const lists = await new AxeBuilder({ page }).analyze();
		await page.getByRole("button", { name: "Edit Oats" }).click();
		await expect(
			page.getByRole("dialog", { name: "Edit item" }),
			"The grocery edit dialog should open before the axe scan",
		).toBeVisible();
		const listDialog = await new AxeBuilder({ page }).analyze();
		// Assert
		expect(meals.violations, `Meals should pass axe in ${mode} mode`).toEqual(
			[],
		);
		expect(
			recipeDialog.violations,
			`The recipe dialog should pass axe in ${mode} mode`,
		).toEqual([]);
		expect(lists.violations, `Lists should pass axe in ${mode} mode`).toEqual(
			[],
		);
		expect(
			listDialog.violations,
			`The grocery dialog should pass axe in ${mode} mode`,
		).toEqual([]);
	});
}

test("Meal, recipe and grocery controls meet the 44 pixel touch target", async ({
	page,
	request,
}) => {
	// Arrange
	await seedGroceries(request);
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/#meals");
	const meals = page.getByRole("region", { name: "Meals" });
	await expect(
		meals.locator("[data-week-plan] button").first(),
		"Dinner slots should render before measuring touch targets",
	).toBeVisible();
	// Act
	await expectTouchTarget(
		meals.getByRole("button", { name: "Previous seven days" }),
		"Previous seven days",
	);
	await expectTouchTarget(
		meals.locator("[data-week-plan] button").first(),
		"Dinner day",
	);
	await expectTouchTarget(
		meals.getByRole("button", { name: "Favorites" }),
		"Favorites",
	);
	await meals.getByRole("button", { name: "Add a recipe" }).click();
	const recipeDialog = page.getByRole("dialog", { name: "Add a recipe" });
	await expect(recipeDialog, "The recipe dialog should open").toBeVisible();
	const recipeControls = recipeDialog.locator(
		"button, input, select, textarea",
	);
	const recipeCount = await recipeControls.count();
	expect(
		recipeCount,
		"The recipe dialog should expose controls",
	).toBeGreaterThan(0);
	for (let index = 0; index < recipeCount; index += 1) {
		const control = recipeControls.nth(index);
		if (!(await control.isVisible())) continue;
		const name =
			(await control.getAttribute("aria-label")) ||
			(await control.getAttribute("name")) ||
			(await control.evaluate((element) => element.textContent)) ||
			`recipe control ${index + 1}`;
		await expectTouchTarget(control, name.replace(/\s+/g, " ").trim());
	}
	await page.goto("/#groceries");
	const lists = page.getByRole("region", { name: "Groceries" });
	await expectTouchTarget(
		lists.getByRole("checkbox", { name: "Purchased Oats" }),
		"Purchased Oats",
	);
	await expectTouchTarget(
		lists.getByRole("button", { name: "Edit Oats" }),
		"Edit Oats",
	);
	await expectTouchTarget(
		lists.getByRole("button", { name: "Delete Oats" }),
		"Delete Oats",
	);
	await lists.getByRole("button", { name: "Edit Oats" }).click();
	const editDialog = page.getByRole("dialog", { name: "Edit item" });
	await expect(editDialog, "The grocery edit dialog should open").toBeVisible();
	const editControls = editDialog.locator("button, input, select, textarea");
	const editCount = await editControls.count();
	// Assert
	expect(
		editCount,
		"The grocery dialog should expose controls",
	).toBeGreaterThan(0);
	for (let index = 0; index < editCount; index += 1) {
		const control = editControls.nth(index);
		if (!(await control.isVisible())) continue;
		const name =
			(await control.getAttribute("aria-label")) ||
			(await control.getAttribute("name")) ||
			(await control.evaluate((element) => element.textContent)) ||
			`grocery dialog control ${index + 1}`;
		await expectTouchTarget(control, name.replace(/\s+/g, " ").trim());
	}
});

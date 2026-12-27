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

async function seedCookbook(request: APIRequestContext) {
	const current = await request.get("/api/v1/household/cookbook");
	expect(current.ok(), "The cookbook should be readable").toBe(true);
	const book = (await current.json()) as {
		recipes: { name: string }[];
		meals: unknown[];
	};
	if (book.recipes.some((recipe) => recipe.name === "Lemon rice")) return;
	const saved = await request.put("/api/v1/household/cookbook", {
		headers: { "If-Match": current.headers().etag ?? "" },
		data: {
			recipes: [
				...book.recipes,
				{
					name: "Lemon rice",
					serves: 4,
					ingredients: "2 cups rice\n1 lemon\nsalt",
					method: "Simmer the rice, then stir in the lemon.",
					photo: null,
					favorite: false,
				},
			],
			meals: book.meals,
		},
	});
	expect(saved.status(), "The sample recipe should be saved").toBe(204);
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

async function checkboxCenter(control: Locator) {
	const page = control.page();
	const shot = await control.screenshot();
	return page.evaluate(
		async (bytes) => {
			const bitmap = await createImageBitmap(
				new Blob([new Uint8Array(bytes)], { type: "image/png" }),
			);
			const canvas = document.createElement("canvas");
			canvas.width = bitmap.width;
			canvas.height = bitmap.height;
			const context = canvas.getContext("2d");
			if (!context) return [0, 0, 0];
			context.drawImage(bitmap, 0, 0);
			const pixel = context.getImageData(
				Math.floor(bitmap.width / 2),
				Math.floor(bitmap.height / 2),
				1,
				1,
			).data;
			return [pixel[0], pixel[1], pixel[2]];
		},
		[...shot],
	);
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
			`Meals at ${viewport.name} should use the expected planner column count`,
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

test("phone grocery Delete stays on the same row as the item name", async ({
	page,
	request,
}) => {
	// Arrange
	await seedGroceries(request);
	await page.setViewportSize({ width: 430, height: 932 });
	await page.goto("/#groceries");
	const row = page.locator("li.item").filter({ hasText: "Oats" });
	await expect(
		row.getByText("Oats", { exact: true }),
		"The sample grocery should render before the row is measured",
	).toBeVisible();
	// Act
	const aligned = await row.evaluate((element) => {
		const name = element.querySelector("span");
		const remove = element.querySelector('button[aria-label^="Delete "]');
		if (!name || !remove) return false;
		const nameBox = name.getBoundingClientRect();
		const removeBox = remove.getBoundingClientRect();
		return removeBox.top < nameBox.bottom && removeBox.bottom > nameBox.top;
	});
	// Assert
	expect(
		aligned,
		"Phone Delete should stay on the same row as the grocery name",
	).toBe(true);
	await expectNoHorizontalOverflow(page, "Phone grocery rows");
});

test("migrated text fields keep a visible border", async ({
	page,
	request,
}) => {
	// Arrange
	await seedCookbook(request);
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/#meals");
	const meals = page.getByRole("region", { name: "Meals" });
	await meals.getByRole("button", { name: /Feb 29/ }).click();
	await meals.getByRole("button", { name: "Add a recipe" }).click();
	const dialog = page.getByRole("dialog", { name: "Add a recipe" });
	await expect(dialog, "The recipe dialog should open").toBeVisible();
	// Act
	const mealFields = [
		meals.getByLabel("Dinner", { exact: true }),
		meals.getByLabel("Planned servings"),
		meals.getByLabel("Search recipes"),
		dialog.getByLabel("Recipe name"),
	];
	await expectBorders(mealFields);
	await page.goto("/#groceries");
	// Assert
	await expectBorders([page.getByLabel("Grocery item")]);
});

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

test("recipe text uses the body font and keeps its line breaks", async ({
	page,
	request,
}) => {
	// Arrange
	await seedCookbook(request);
	await page.goto("/#meals");
	const recipe = page.getByRole("heading", { name: "Lemon rice" });
	await expect(recipe, "The sample recipe should render").toBeVisible();
	// Act
	const recipeFont = await page
		.locator(".recipe pre")
		.first()
		.evaluate((element) => getComputedStyle(element).fontFamily);
	await page.getByRole("button", { name: /Feb 29/ }).click();
	const previewFont = await page
		.locator("pre[aria-live='polite']")
		.evaluate((element) => getComputedStyle(element).fontFamily);
	// Assert
	expect(
		recipeFont,
		"Recipe ingredients and steps should use the body font",
	).not.toMatch(/monospace/i);
	expect(
		previewFont,
		"The dinner ingredient preview should use the body font",
	).not.toMatch(/monospace/i);
});

test("dark grocery checkboxes are not an opaque grey fill", async ({
	page,
	request,
}) => {
	// Arrange
	await seedGroceries(request);
	await seedTheme(page, "dark");
	await page.goto("/#groceries");
	await expect(
		page.locator("html"),
		"The dark checkbox check should run on the dark theme",
	).toHaveAttribute("data-theme", "dark");
	const box = page.getByRole("checkbox", { name: "Purchased Oats" });
	await expect(
		box,
		"The unchecked grocery checkbox should be visible",
	).toBeVisible();
	// Act
	const center = await checkboxCenter(box);
	const red = center[0] ?? 0;
	const green = center[1] ?? 0;
	const blue = center[2] ?? 0;
	const channels = [red, green, blue];
	const grey =
		channels.every((channel) => channel >= 40 && channel <= 90) &&
		Math.max(...channels) - Math.min(...channels) <= 8;
	// Assert
	expect(
		grey,
		"An unchecked dark checkbox should not be an opaque grey square",
	).toBe(false);
});

test("phone recipe dialogs do not scroll sideways", async ({
	page,
	request,
}) => {
	// Arrange
	await seedCookbook(request);
	await page.setViewportSize({ width: 430, height: 932 });
	await page.goto("/#meals");
	const meals = page.getByRole("region", { name: "Meals" });
	// Act
	await meals.getByRole("button", { name: "Add a recipe" }).click();
	const addDialog = page.getByRole("dialog", { name: "Add a recipe" });
	await expect(addDialog, "The add recipe dialog should open").toBeVisible();
	const addFit = await addDialog.evaluate((dialog) => {
		const form = dialog.querySelector("form");
		return {
			dialog: dialog.scrollWidth <= dialog.clientWidth,
			form: form ? form.scrollWidth <= form.clientWidth : false,
		};
	});
	await expectNoHorizontalOverflow(page, "Phone add recipe dialog");
	await addDialog.getByRole("button", { name: "Close" }).click();
	await meals.getByRole("button", { name: "Edit Lemon rice" }).click();
	const editDialog = page.getByRole("dialog", { name: "Edit recipe" });
	await expect(editDialog, "The edit recipe dialog should open").toBeVisible();
	const editFit = await editDialog.evaluate((dialog) => {
		const form = dialog.querySelector("form");
		return {
			dialog: dialog.scrollWidth <= dialog.clientWidth,
			form: form ? form.scrollWidth <= form.clientWidth : false,
		};
	});
	// Assert
	expect(
		addFit.dialog,
		"The add recipe dialog should not scroll sideways",
	).toBe(true);
	expect(addFit.form, "The add recipe form should not scroll sideways").toBe(
		true,
	);
	expect(
		editFit.dialog,
		"The edit recipe dialog should not scroll sideways",
	).toBe(true);
	expect(editFit.form, "The edit recipe form should not scroll sideways").toBe(
		true,
	);
	await expectNoHorizontalOverflow(page, "Phone edit recipe dialog");
});

test("keyboard focus draws the shared focus ring on a native input", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/#groceries");
	const input = page.getByLabel("Grocery item");
	await expect(
		input,
		"The grocery input should be ready for keyboard focus",
	).toBeVisible();
	// Act
	await page.locator("body").click({ position: { x: 8, y: 8 } });
	for (let step = 0; step < 24; step += 1) {
		await page.keyboard.press("Tab");
		if (await input.evaluate((element) => element === document.activeElement))
			break;
	}
	const ring = await input.evaluate((element) => {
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
	expect(ring.focused, "Keyboard focus should land on the grocery input").toBe(
		true,
	);
	expect(
		ring.outlineColor === focus || ring.shadow.includes(focus),
		"A focused native input should use the shared focus colour",
	).toBe(true);
	expect(
		ring.outlineWidth,
		"A focused native input should draw a visible focus ring",
	).toBeGreaterThanOrEqual(2);
});

for (const viewport of [
	{ name: "desktop", width: 1440, height: 900 },
	{ name: "wall", width: 1280, height: 800 },
] as const) {
	test(`grocery add and paste fields fill the card at ${viewport.name} width`, async ({
		page,
	}) => {
		// Arrange
		await page.setViewportSize({
			width: viewport.width,
			height: viewport.height,
		});
		await page.goto("/#groceries");
		const card = page.locator("[data-list-card]");
		const input = page.getByLabel("Grocery item");
		await expect(input, "The grocery input should render").toBeVisible();
		// Act
		const add = await card.evaluate((element) => {
			const field = element.querySelector("#new-grocery");
			const button = element.querySelector(
				'hos-button[variant="primary"], hos-button',
			);
			const surface = element.querySelector(".hos-card") ?? element;
			const style = getComputedStyle(surface);
			const pad =
				Number.parseFloat(style.paddingLeft) +
				Number.parseFloat(style.paddingRight);
			return {
				content: surface.clientWidth - pad,
				input: field?.getBoundingClientRect().width ?? 0,
				button: button?.getBoundingClientRect().width ?? 0,
			};
		});
		await page.getByRole("button", { name: "Paste items" }).click();
		const paste = page.locator("#grocery-batch");
		await expect(paste, "The paste textarea should open").toBeVisible();
		const pasteWidth = await paste.evaluate(
			(element) => element.getBoundingClientRect().width,
		);
		// Assert
		expect(
			add.input,
			`The ${viewport.name} grocery input should flex beside Add`,
		).toBeGreaterThanOrEqual(add.content - add.button - 48);
		expect(
			pasteWidth,
			`The ${viewport.name} paste textarea should fill the card`,
		).toBeGreaterThanOrEqual(add.content - 48);
	});
}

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

async function seedHousehold(request: APIRequestContext) {
	const created = await request.post("/api/v1/household/profiles", {
		data: { name: "Riley" },
	});
	expect(
		created.ok() || created.status() === 409,
		"The sample household should include a third profile for colour checks",
	).toBe(true);
	const library = await request.get("/api/v1/household/chores");
	expect(library.ok(), "The chore library should be readable").toBe(true);
	const existing = new Set(
		((await library.json()) as { name: string }[]).map((chore) => chore.name),
	);
	for (const chore of [
		{
			name: "Water plants",
			person: "Family",
			points: 3,
			start: "2028-02-29",
			repeat: "daily",
		},
		{
			name: "Feed cat",
			person: "Alex",
			points: 4,
			start: "2028-02-29",
			repeat: "daily",
		},
		{
			name: "Pack bag",
			person: "Sam",
			points: 5,
			start: "2028-02-29",
			repeat: "daily",
		},
		{
			name: "Read chapter",
			person: "Riley",
			points: 2,
			start: "2028-02-29",
			repeat: "daily",
		},
	]) {
		if (existing.has(chore.name)) continue;
		const response = await request.post("/api/v1/household/chores", {
			data: chore,
		});
		expect(
			response.ok(),
			`The fixture chore ${chore.name} should be created`,
		).toBe(true);
	}
	const board = await request.get("/api/v1/household/rewards?owner=Family");
	expect(board.ok(), "The reward catalog should be readable").toBe(true);
	const rewards = (await board.json()) as { rewards: { name: string }[] };
	if (!rewards.rewards.some((offer) => offer.name === "Cinema trip")) {
		const reward = await request.post("/api/v1/household/rewards", {
			data: { name: "Cinema trip", points: 8 },
		});
		expect(reward.ok(), "The fixture reward should be created").toBe(true);
	}
}

test("Chores uses Direction D person cards, chips and a remaining summary", async ({
	page,
	request,
}) => {
	// Arrange
	await seedHousehold(request);
	await page.setViewportSize({ width: 1600, height: 1000 });
	// Act
	await page.goto("/#chores");
	const chores = page.getByRole("region", { name: "Chores" });
	// Assert
	await expect(
		chores.getByRole("heading", { level: 1, name: "Chores" }),
		"Chores should keep its primary heading",
	).toBeVisible();
	await expect(
		chores.getByLabel("Chore date"),
		"Chores should keep the date control",
	).toBeVisible();
	await expect(
		chores.getByRole("group", { name: "Chore profile" }),
		"Chores should filter people with Direction D chips",
	).toBeVisible();
	await expect(
		chores.getByRole("link", { name: "Rewards" }),
		"Chores should keep a Rewards shortcut",
	).toBeVisible();
	await expect(
		chores.locator("[data-person-card]").first(),
		"Chores should render per-person cards",
	).toBeVisible();
	await expect(
		chores.getByText("Water plants").first(),
		"The family chore should stay visible on its person card",
	).toBeVisible();
	await expect(
		chores.getByText(/of \d+ done/).first(),
		"Each person card should summarise completion progress",
	).toBeVisible();
});

test("Rewards uses Direction D profile pills, catalog cards and points history", async ({
	page,
	request,
}) => {
	// Arrange
	await seedHousehold(request);
	await page.setViewportSize({ width: 1600, height: 1000 });
	// Act
	await page.goto("/#rewards");
	const rewards = page.getByRole("region", { name: "Rewards" });
	// Assert
	await expect(
		rewards.getByRole("heading", { level: 1, name: "Rewards" }),
		"Rewards should keep its primary heading",
	).toBeVisible();
	await expect(
		rewards.getByRole("group", { name: "Points for" }),
		"Rewards should select profiles with Direction D pills",
	).toBeVisible();
	await expect(
		rewards.getByRole("button", { name: "Add reward" }),
		"Rewards should keep the add control",
	).toBeVisible();
	await expect(
		rewards.getByRole("heading", { name: "Reward catalog" }),
		"The reward catalog should stay on the Rewards screen",
	).toBeVisible();
	await expect(
		rewards.getByRole("heading", { name: "Points history" }),
		"Points history should stay on the Rewards screen",
	).toBeVisible();
	await expect(
		rewards.getByText("Cinema trip"),
		"The catalog should show the saved reward",
	).toBeVisible();
});

test("three or more profiles render distinct person-slot colours on Chores", async ({
	page,
	request,
}) => {
	// Arrange
	await seedHousehold(request);
	await page.goto("/#chores");
	const chores = page.getByRole("region", { name: "Chores" });
	await expect(
		chores.getByText("Read chapter").first(),
		"The third profile chore should finish loading before colour checks",
	).toBeVisible();
	// Act
	const colours = await chores
		.locator("[data-person-card]")
		.evaluateAll((cards) =>
			cards.map((card) => {
				const header = card.querySelector("[data-person-header]");
				const style = getComputedStyle(header ?? card);
				return {
					slot: card.getAttribute("data-person"),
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
		"Sample chores for three or more profiles should use distinct person slots",
	).toBeGreaterThanOrEqual(3);
	expect(
		uniqueBackgrounds.size,
		"Distinct person slots should paint distinct card headers",
	).toBeGreaterThanOrEqual(3);
});

for (const viewport of VIEWPORTS) {
	test(`Chores and Rewards fit ${viewport.name} without horizontal overflow`, async ({
		page,
		request,
	}) => {
		// Arrange
		await seedHousehold(request);
		await page.setViewportSize({
			width: viewport.width,
			height: viewport.height,
		});
		// Act
		await page.goto("/#chores");
		await expect(
			page.getByRole("heading", { level: 1, name: "Chores" }),
			"Chores should load before the overflow check",
		).toBeVisible();
		await expectNoHorizontalOverflow(page, `Chores at ${viewport.name}`);
		await page.goto("/#rewards");
		await expect(
			page.getByRole("heading", { level: 1, name: "Rewards" }),
			"Rewards should load before the overflow check",
		).toBeVisible();
		// Assert
		await expectNoHorizontalOverflow(page, `Rewards at ${viewport.name}`);
	});
}

test("phone Chores and Rewards keep a readable single-column stack", async ({
	page,
	request,
}) => {
	// Arrange
	await seedHousehold(request);
	await page.setViewportSize({ width: 430, height: 932 });
	await page.goto("/#chores");
	const chores = page.getByRole("region", { name: "Chores" });
	await expect(
		chores.locator("[data-person-card]").first(),
		"Phone Chores should show person cards before measuring columns",
	).toBeVisible();
	// Act
	const choreColumns = await chores
		.locator("[data-person-grid]")
		.evaluate(
			(grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length,
		);
	const cardBox = await chores
		.locator("[data-person-card]")
		.first()
		.boundingBox();
	await page.goto("/#rewards");
	const rewards = page.getByRole("region", { name: "Rewards" });
	await expect(
		rewards.getByRole("heading", { name: "Reward catalog" }),
		"Phone Rewards should show the catalog before measuring columns",
	).toBeVisible();
	const rewardColumns = await rewards
		.locator("[data-reward-grid]")
		.evaluate(
			(grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length,
		);
	// Assert
	expect(
		choreColumns,
		"Phone Chores should stack person cards in one column",
	).toBe(1);
	expect(
		rewardColumns,
		"Phone Rewards should stack catalog and history in one column",
	).toBe(1);
	expect(
		cardBox?.width ?? 0,
		"Phone chore cards should stay wide enough to read comfortably",
	).toBeGreaterThanOrEqual(280);
	await expectNoHorizontalOverflow(page, "Phone Rewards");
});

for (const mode of ["light", "dark"] as const) {
	test(`Chores and Rewards pass axe in ${mode} mode`, async ({
		page,
		request,
	}) => {
		// Arrange
		await seedHousehold(request);
		await page.setViewportSize({ width: 1280, height: 800 });
		await seedTheme(page, mode);
		// Act
		await page.goto("/#chores");
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode before the Chores scan`,
		).toHaveAttribute("data-theme", mode);
		await expect(
			page.getByRole("button", { name: "Manage chores" }),
			"Chores should finish rendering before the axe scan",
		).toBeVisible();
		await expect(
			page.getByText("Water plants").first(),
			"The chore schedule should finish loading before the axe scan",
		).toBeVisible();
		const chores = await new AxeBuilder({ page }).analyze();
		await page.getByRole("button", { name: "Manage chores" }).click();
		await page.getByRole("button", { name: "Add chore" }).click();
		await expect(
			page.getByRole("dialog"),
			"The add chore dialog should open before the axe scan",
		).toBeVisible();
		const choreDialog = await new AxeBuilder({ page }).analyze();
		await page.goto("/#rewards");
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode before the Rewards scan`,
		).toHaveAttribute("data-theme", mode);
		await expect(
			page.getByRole("heading", { level: 1, name: "Rewards" }),
			"Rewards should render its heading before the axe scan",
		).toBeVisible();
		const rewards = await new AxeBuilder({ page }).analyze();
		await page.getByRole("button", { name: "Add reward" }).click();
		await expect(
			page.getByRole("dialog"),
			"The add reward dialog should open before the axe scan",
		).toBeVisible();
		const rewardDialog = await new AxeBuilder({ page }).analyze();
		// Assert
		expect(
			chores.violations,
			`Chores should pass axe checks in ${mode} mode`,
		).toEqual([]);
		expect(
			choreDialog.violations,
			`The chore dialog should pass axe checks in ${mode} mode`,
		).toEqual([]);
		expect(
			rewards.violations,
			`Rewards should pass axe checks in ${mode} mode`,
		).toEqual([]);
		expect(
			rewardDialog.violations,
			`The reward dialog should pass axe checks in ${mode} mode`,
		).toEqual([]);
	});
}

test("Chores and Rewards dialog controls meet the 44 pixel touch target", async ({
	page,
	request,
}) => {
	// Arrange
	await seedHousehold(request);
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/#chores");
	// Act
	await page.getByRole("button", { name: "Manage chores" }).click();
	await page.getByRole("button", { name: "Add chore" }).click();
	const choreDialog = page.getByRole("dialog");
	await expect(
		choreDialog.getByRole("heading", { name: /chore/i }),
		"The chore editor dialog should open",
	).toBeVisible();
	const choreControls = choreDialog.locator("button, input, select, textarea");
	const choreCount = await choreControls.count();
	expect(
		choreCount,
		"The chore dialog should expose form controls",
	).toBeGreaterThan(0);
	for (let index = 0; index < choreCount; index += 1) {
		const control = choreControls.nth(index);
		if (!(await control.isVisible())) continue;
		const name =
			(await control.getAttribute("aria-label")) ||
			(await control.getAttribute("name")) ||
			(await control.textContent()) ||
			`chore dialog control ${index + 1}`;
		await expectTouchTarget(control, name.replace(/\s+/g, " ").trim());
	}
	await page.goto("/#rewards");
	await page.getByRole("button", { name: "Add reward" }).click();
	const rewardDialog = page.getByRole("dialog");
	await expect(
		rewardDialog.getByRole("heading", { name: /reward/i }),
		"The reward editor dialog should open",
	).toBeVisible();
	const rewardControls = rewardDialog.locator(
		"button, input, select, textarea",
	);
	const rewardCount = await rewardControls.count();
	// Assert
	expect(
		rewardCount,
		"The reward dialog should expose form controls",
	).toBeGreaterThan(0);
	for (let index = 0; index < rewardCount; index += 1) {
		const control = rewardControls.nth(index);
		if (!(await control.isVisible())) continue;
		const name =
			(await control.getAttribute("aria-label")) ||
			(await control.getAttribute("name")) ||
			(await control.textContent()) ||
			`reward dialog control ${index + 1}`;
		await expectTouchTarget(control, name.replace(/\s+/g, " ").trim());
	}
});

test("Chores completion toggles and library actions meet the 44 pixel touch target", async ({
	page,
	request,
}) => {
	// Arrange
	await seedHousehold(request);
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto("/#chores");
	const chores = page.getByRole("region", { name: "Chores" });
	await expect(
		chores.getByText("Feed cat").first(),
		"The sample chore should load before measuring touch targets",
	).toBeVisible();
	// Act
	const complete = chores.getByRole("button", { name: "Complete Feed cat" });
	await expectTouchTarget(complete, "Complete Feed cat");
	await chores.getByRole("button", { name: "Manage chores" }).click();
	const library = page.getByRole("region", { name: "Chore library" });
	const edit = library.getByRole("button", { name: "Edit Feed cat" });
	const remove = library.getByRole("button", { name: "Remove Feed cat" });
	// Assert
	await expectTouchTarget(edit, "Edit Feed cat");
	await expectTouchTarget(remove, "Remove Feed cat");
});

test("a future open chore shows no completed check icon", async ({
	page,
	request,
}) => {
	// Arrange
	await seedHousehold(request);
	await page.setViewportSize({ width: 1600, height: 1000 });
	await page.goto("/#chores");
	const chores = page.getByRole("region", { name: "Chores" });
	await expect(
		chores.getByText("Water plants").first(),
		"The sample schedule should load before choosing a future date",
	).toBeVisible();
	// Act
	await chores.getByLabel("Chore date").fill("2028-03-05");
	await expect(
		chores.getByLabel("Chore date"),
		"Chores should keep the chosen future date",
	).toHaveValue("2028-03-05");
	await expect(
		chores.getByText("Water plants").first(),
		"The daily family chore should still appear on the future date",
	).toBeVisible();
	const openRow = chores
		.locator(".chore-row")
		.filter({ hasText: "Water plants" })
		.first();
	// Assert
	await expect(
		openRow.getByText("Open"),
		"A future chore that is not completed should still read Open",
	).toBeVisible();
	await expect(
		chores.getByText("0 of 1 done").first(),
		"A person card with one open future chore should still report 0 of 1 done",
	).toBeVisible();
	await expect(
		openRow.locator(".toggle.done"),
		"An open future chore should not show the completed check icon",
	).toHaveCount(0);
	await expect(
		openRow.locator("hos-icon"),
		"An open future chore should not render the circle-check icon",
	).toHaveCount(0);
	await expect(
		openRow.locator(".toggle.pending"),
		"An open future chore should show an empty pending circle",
	).toHaveCount(1);
	await expect(
		openRow.locator(".toggle.pending"),
		"The pending circle should stay hidden from assistive technology",
	).toHaveAttribute("aria-hidden", "true");
	await expect(
		openRow.getByRole("button"),
		"A future open chore should not expose a Complete button",
	).toHaveCount(0);
	await chores.getByLabel("Chore date").fill("2028-02-29");
	await expect(
		chores.getByRole("button", { name: "Complete Water plants" }),
		"Today's open chore should keep its Complete button",
	).toBeVisible();
});

for (const mode of ["light", "dark"] as const) {
	test(`future open chores pass axe in ${mode} mode`, async ({
		page,
		request,
	}) => {
		// Arrange
		await seedHousehold(request);
		await page.setViewportSize({ width: 1280, height: 800 });
		await seedTheme(page, mode);
		await page.goto("/#chores");
		const chores = page.getByRole("region", { name: "Chores" });
		await expect(
			page.locator("html"),
			`The document should apply ${mode} mode before the future Chores scan`,
		).toHaveAttribute("data-theme", mode);
		await expect(
			chores.getByText("Water plants").first(),
			"The chore schedule should finish loading before choosing a future date",
		).toBeVisible();
		// Act
		await chores.getByLabel("Chore date").fill("2028-03-05");
		await expect(
			chores.getByText("Water plants").first(),
			"The future schedule should finish loading before the axe scan",
		).toBeVisible();
		await expect(
			chores.locator(".toggle.pending").first(),
			"Future open chores should show the pending circle before the axe scan",
		).toBeVisible();
		const scan = await new AxeBuilder({ page }).analyze();
		// Assert
		expect(
			scan.violations,
			`Future open chores should pass axe checks in ${mode} mode`,
		).toEqual([]);
	});
}

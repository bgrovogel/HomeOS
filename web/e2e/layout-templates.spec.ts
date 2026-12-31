import { expect, test } from "./fixtures";

test("previewing and cancelling a wall layout keeps the active screen and its undo step", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/#overview");
	await page.getByText("Display settings", { exact: true }).click();
	const width = page.getByLabel("Calendar width", { exact: true });
	await width.selectOption("compact");
	await page.getByText("Manage dashboards", { exact: true }).click();
	const active = page.getByLabel("Active dashboard", { exact: true });
	const undo = page.getByRole("button", { name: "Undo resize", exact: true });

	// Act
	await page
		.getByRole("button", { name: "Layout templates", exact: true })
		.click();
	await page.getByRole("button", { name: "Kitchen", exact: true }).click();
	const preview = page.getByRole("list", {
		name: "Layout preview",
		exact: true,
	});
	await expect(
		preview.getByRole("listitem").first(),
		"Dinner leads the kitchen display",
	).toContainText("Tonight's dinner");
	await page
		.getByRole("button", { name: "Cancel preview", exact: true })
		.click();

	// Assert
	await expect(
		preview,
		"Closing the preview leaves no extra widgets",
	).toHaveCount(0);
	await expect(
		active.locator("option"),
		"Trying a template does not add a dashboard",
	).toHaveCount(1);
	await expect(undo, "Preview does not consume an undo step").toBeEnabled();
	await expect(width, "The original widget keeps its width").toHaveValue(
		"compact",
	);
});

test("family templates preview without a save, then create exactly one reversible dashboard", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#overview");
	await page.getByText("Manage dashboards", { exact: true }).click();
	await page
		.getByRole("button", { name: "Layout templates", exact: true })
		.click();
	const name = page.getByLabel("New dashboard name", { exact: true });
	const create = page.getByRole("button", {
		name: "Create from template",
		exact: true,
	});
	const active = page.getByLabel("Active dashboard", { exact: true });
	const selected = active.locator("option:checked");
	const preview = page.getByRole("list", {
		name: "Layout preview",
		exact: true,
	});
	await expect(
		preview.getByRole("listitem").first(),
		"The family plan starts with Calendar",
	).toContainText("Calendar");
	await name.fill("Overview");
	await create.click();
	await expect(
		page.getByRole("alert").filter({ hasText: /different dashboard name/ }),
		"Template names use the same validation rules",
	).toBeVisible();
	await name.fill("Kitchen wall");
	await page.getByRole("button", { name: "Kitchen", exact: true }).click();
	await expect(name, "Changing presets retains a custom name").toHaveValue(
		"Kitchen wall",
	);
	await expect(
		selected,
		"Trying another layout does not switch dashboards",
	).toHaveText("Overview");

	// Act
	await create.click();
	await expect(selected, "The new dashboard is ready to use").toHaveText(
		"Kitchen wall",
	);
	const cards = page.locator("main > article:visible");
	await expect(cards, "Kitchen includes four visible widgets").toHaveCount(4);
	await expect(
		cards.first(),
		"The actual board starts with dinner",
	).toHaveAccessibleName("Tonight's dinner");
	await expect(
		cards.nth(1),
		"The shopping list uses the short size from the preview",
	).toHaveAttribute("data-height", "short");
	await page
		.getByRole("button", { name: "Undo new dashboard", exact: true })
		.click();

	// Assert
	await expect(
		selected,
		"One undo returns to the original dashboard",
	).toHaveText("Overview");
	await expect(
		active.locator("option"),
		"Undo removes the entire new layout",
	).toHaveCount(1);
});

test("template drafts are scoped to a profile and only offer supported features", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#settings");
	await page.getByText("Manage dashboards", { exact: true }).click();
	const templates = page.getByRole("button", {
		name: "Layout templates",
		exact: true,
	});
	await templates.click();
	const title = page.getByLabel("New dashboard name", { exact: true });
	await title.fill("Temporary draft");

	// Act
	await page
		.getByLabel("Layout profile", { exact: true })
		.selectOption({ label: "Family" });
	await templates.click();

	// Assert
	await expect(title, "The next profile gets its own suggestion").toHaveValue(
		"Family day",
	);
	await expect(
		page.getByRole("button", { name: "Home watch", exact: true }),
		"A host without a camera panel cannot create a camera dashboard",
	).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Create from template", exact: true }),
		"Opening the chooser creates nothing",
	).toBeEnabled();
});

test("only the confirmed plan is published to a linked household", async ({
	page,
	context,
}) => {
	// Arrange
	let revision = "";
	let boards: unknown[] = [];
	let updates = 0;
	await context.route("**/api/v1/household/layouts/*", async (route) => {
		if (route.request().method() === "PUT") {
			updates++;
			boards = (route.request().postDataJSON() as { boards: unknown[] }).boards;
			revision = updates.toString().padStart(32, "0");
		}
		await route.fulfill({ json: { revision, boards } });
	});
	await page.goto("/#settings");
	await page.getByText("Manage dashboards", { exact: true }).click();
	const profile = page.getByLabel("Layout profile", { exact: true });
	await profile.selectOption({ label: "Family" });
	await page.getByRole("button", { name: "Set up sync", exact: true }).click();
	await page
		.getByRole("button", { name: "Share layouts", exact: true })
		.click();
	await expect(
		page.getByText("Family · Sync on", { exact: true }),
		"The owner enabled sharing",
	).toBeVisible();

	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	await button("Layout templates").click();
	await button("Kitchen").click();
	await expect(
		page.getByText(/on all linked displays/),
		"The name and linked target are visible before publishing",
	).toBeVisible();
	await expect(
		page.getByLabel("New dashboard name", { exact: true }),
		"A starter name saves typing on wall panels",
	).toHaveValue("Kitchen");
	expect(updates, "Opening and choosing a sample sends no revision").toBe(1);

	// Act
	await button("Create from template").click();
	await expect(
		page,
		"A dashboard made in Settings opens on Overview",
	).toHaveURL(/#overview$/);
	await expect
		.poll(() => updates, "Creating publishes one board change")
		.toBe(2);

	// Assert
	expect(boards, "The linked profile retains its original board").toHaveLength(
		2,
	);
	expect(
		boards[1],
		"The confirmed starter name reaches the shared collection",
	).toMatchObject({ name: "Kitchen" });
	expect(
		JSON.stringify(boards),
		"The shared copy excludes display-only preferences",
	).not.toContain("preferences");
});

test("an eligible screen previews the camera layout without starting a stream", async ({
	page,
}) => {
	// Arrange
	let media = 0;
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.route("**/api/v1/**/cameras/**", (route) => {
		media++;
		return route.abort();
	});
	await page.goto("/#settings");
	await page.getByText("Manage dashboards", { exact: true }).click();

	// Act
	await page
		.getByRole("button", { name: "Layout templates", exact: true })
		.click();
	await page.getByRole("button", { name: "Home watch", exact: true }).click();

	// Assert
	await expect(
		page
			.getByRole("list", { name: "Layout preview" })
			.getByRole("listitem")
			.first(),
		"The camera widget leads the security display",
	).toContainText("Cameras");
	expect(media, "The layout sketch does not request camera media").toBe(0);
});

test("receiving the same dashboard under a newer revision keeps the template draft", async ({
	page,
	context,
}) => {
	// Arrange
	let revision = "";
	let boards: unknown[] = [];
	let updates = 0;
	await context.route("**/api/v1/household/layouts/*", async (route) => {
		if (route.request().method() === "PUT") {
			updates++;
			boards = (route.request().postDataJSON() as { boards: unknown[] }).boards;
			revision = updates.toString().padStart(32, "0");
		}
		await route.fulfill({ json: { revision, boards } });
	});
	await page.goto("/#settings");
	await page.getByText("Manage dashboards", { exact: true }).click();
	const profile = page.getByLabel("Layout profile", { exact: true });
	await profile.selectOption({ label: "Family" });
	await page.getByRole("button", { name: "Set up sync", exact: true }).click();
	await page
		.getByRole("button", { name: "Share layouts", exact: true })
		.click();
	await expect(
		page.getByText("Family · Sync on", { exact: true }),
		"The owner enabled sharing",
	).toBeVisible();

	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	await button("Layout templates").click();
	await button("Kitchen").click();
	const name = page.getByLabel("New dashboard name", { exact: true });
	await name.fill("Wall plan");
	revision = "a".repeat(32);

	// Act
	const incoming = page.waitForResponse(
		(response) =>
			response.url().includes("/household/layouts/") &&
			response.request().method() === "GET",
	);
	await button("Sync now").click();
	await incoming;
	await expect(
		button("Sync now"),
		"Review resumes after the refresh",
	).toBeEnabled();

	// Assert
	await expect(
		name,
		"A sync acknowledgment is not a selection change",
	).toHaveValue("Wall plan");
	await expect(
		button("Kitchen"),
		"The chosen starter also survives",
	).toHaveAttribute("aria-pressed", "true");
});

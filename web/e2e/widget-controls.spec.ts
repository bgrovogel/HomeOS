import { expect, test } from "./fixtures";

test("custom widget heading, icon, shortcut and primary action survive reload only on Overview", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#settings");
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByText("Widget appearance", { exact: true }).click();
	const picker = page.getByLabel("Choose widget", { exact: true });
	await picker.selectOption({ label: "Calendar" });
	const preview = page.getByRole("region", { name: "Widget preview" });
	const heading = page.getByLabel("Widget heading", { exact: true });

	// Act
	await heading.fill("Family plans");
	await page.getByLabel("Widget icon", { exact: true }).selectOption("star");
	await page.getByLabel("Shortcut", { exact: true }).selectOption("groceries");
	await page.getByLabel("Main action", { exact: true }).selectOption("hide");
	await expect(
		preview.getByRole("heading"),
		"The preview shows the edited heading",
	).toHaveText("Family plans");
	await picker.selectOption({ label: "Chores today" });
	await expect(
		heading,
		"Changing widgets loads a separate preference",
	).toHaveValue("");
	await page.goto("/#overview");
	await page.reload();

	// Assert
	const widget = page.getByRole("article", {
		name: "Family plans",
		exact: true,
	});
	await expect(
		widget.getByRole("heading"),
		"The custom title persists",
	).toHaveText("Family plans");
	await expect(
		widget.locator("h2 hos-icon"),
		"The chosen icon accompanies the heading",
	).toHaveCount(1);
	await expect(
		widget.getByRole("button", { name: "New event" }),
		"This panel hides its main action",
	).toHaveCount(0);
	await widget.getByRole("link", { name: "Groceries", exact: true }).click();
	await expect(page, "The shortcut opens the selected page").toHaveURL(
		/#groceries$/,
	);
	await page.goto("/#calendar");
	await expect(
		page.getByRole("heading", { name: "Family calendar" }),
		"The full page keeps its title",
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "New event" }),
		"The full calendar still allows event creation",
	).toBeVisible();
});

test("widget reset restores the summary action and ignores untrusted destinations", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#overview");
	await page.evaluate(() =>
		localStorage.setItem(
			"homeos.preview.style.Chores today.v1",
			JSON.stringify({
				heading: "<b>Tasks</b>",
				icon: "missing",
				shortcut: "https://example.invalid",
				action: "hide",
			}),
		),
	);
	await page.reload();
	const card = page.getByRole("article", { name: "<b>Tasks</b>", exact: true });

	// Act
	await expect(card.getByRole("heading"), "Headings are plain text").toHaveText(
		"<b>Tasks</b>",
	);
	await expect(
		card.getByRole("link"),
		"A hidden action and invalid shortcut render no links",
	).toHaveCount(0);
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByText("Widget appearance", { exact: true }).click();
	await page
		.getByLabel("Choose widget", { exact: true })
		.selectOption({ label: "Chores today" });
	await page.getByRole("button", { name: "Reset widget style" }).click();

	// Assert
	const restored = page.getByRole("article", {
		name: "Chores today",
		exact: true,
	});
	await expect(
		restored.getByRole("link", { name: "Open chores" }),
		"Reset restores the built-in link",
	).toHaveAttribute("href", "#chores");
	await expect(
		restored.getByRole("heading"),
		"Reset restores its original heading",
	).toHaveText("Chores today");
});

test("narrow display can customize a device card without changing its siblings", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 320, height: 800 });
	await page.goto("/#settings");
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByText("Widget appearance", { exact: true }).click();
	await page
		.getByLabel("Choose widget", { exact: true })
		.selectOption({ label: "Device states" });

	// Act
	await page
		.getByLabel("Widget heading", { exact: true })
		.fill("Downstairs lights and climate");
	await page
		.getByLabel("Widget icon", { exact: true })
		.selectOption("lightbulb");
	await page.getByLabel("Main action", { exact: true }).selectOption("hide");
	await page.getByLabel("Shortcut", { exact: true }).selectOption("settings");
	await page.goto("/#overview");
	const widget = page.getByRole("article", {
		name: "Downstairs lights and climate",
		exact: true,
	});

	// Assert
	await expect(
		widget.getByRole("heading"),
		"A device summary uses its custom heading",
	).toHaveText("Downstairs lights and climate");
	await expect(
		widget.getByRole("link", { name: "Open devices" }),
		"Only this card hides its action",
	).toHaveCount(0);
	await expect(
		widget.getByRole("link", { name: "Settings", exact: true }),
		"The custom shortcut is still available",
	).toHaveAttribute("href", "#settings");
	await expect(
		page
			.getByRole("article", { name: "House & weather", exact: true })
			.getByRole("link", { name: "Open devices" }),
		"The other summary retains its default action",
	).toBeVisible();
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
		"Custom widget content fits phone width",
	).toBe(true);
});

test("camera shortcut follows the pages available on this host", async ({
	page,
}) => {
	// Arrange
	const capabilities = "**/api/v1/capabilities";
	await page.route(capabilities, (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.goto("/#settings");
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByText("Widget appearance", { exact: true }).click();
	await page
		.getByLabel("Choose widget", { exact: true })
		.selectOption({ label: "Calendar" });

	// Act
	await page.getByLabel("Shortcut", { exact: true }).selectOption("cameras");
	await page.goto("/#overview");
	const calendar = page.getByRole("article", { name: "Calendar", exact: true });
	const cameras = calendar.getByRole("link", { name: "Cameras", exact: true });
	await expect(
		cameras,
		"The pilot can open the camera page from Calendar",
	).toHaveAttribute("href", "#cameras");
	await page.unroute(capabilities);
	await page.route(capabilities, (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: false },
		}),
	);
	await page.reload();

	// Assert
	await expect(
		calendar,
		"The calendar is still available on this host",
	).toBeVisible();
	await expect(
		cameras,
		"A stale shortcut to a missing page disappears",
	).toHaveCount(0);
});

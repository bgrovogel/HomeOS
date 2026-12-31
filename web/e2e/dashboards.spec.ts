import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

test("a named dashboard preserves legacy layout and isolates a copied Calendar across reload", async ({
	page,
}) => {
	// Arrange
	await page.addInitScript(() => {
		if (!localStorage.getItem("homeos.preview.dashboards.v1")) {
			localStorage.setItem("homeos.preview.width.Calendar.v1", "compact");
			localStorage.setItem(
				"homeos.preview.style.Calendar.v1",
				JSON.stringify({ heading: "Family plans" }),
			);
		}
	});
	await page.goto("/#overview");
	const picker = page.getByLabel("Active dashboard", { exact: true });
	const source = page.getByRole("article", {
		name: "Family plans",
		exact: true,
	});
	await expect(
		source,
		"The existing heading loads before migration",
	).toBeVisible();
	await page.getByText("Manage dashboards", { exact: true }).click();
	await page.getByLabel("Dashboard name", { exact: true }).fill("Hallway");
	await page
		.getByRole("button", { name: "Copy dashboard", exact: true })
		.click();

	// Act
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByText("Widget appearance", { exact: true }).click();
	const widget = page.getByLabel("Choose widget", { exact: true });
	await widget.selectOption({ label: "Calendar" });
	await page
		.getByRole("button", { name: "Duplicate widget", exact: true })
		.click();
	const heading = page.getByLabel("Widget heading", { exact: true });
	await expect(
		heading,
		"The new selection inherits the initial title",
	).toHaveValue("Family plans");
	await heading.fill("Work week");
	await page.getByLabel("Color", { exact: true }).selectOption("mint");
	await page
		.getByLabel("Calendar copy 1 width", { exact: true })
		.selectOption("full");
	await page
		.getByLabel("Calendar copy 1 height", { exact: true })
		.selectOption("tall");
	await page.getByText("Panel order", { exact: true }).click();
	await page
		.getByLabel("Calendar copy 1 widget position", { exact: true })
		.selectOption("1");
	const copy = page.getByRole("article", { name: "Work week", exact: true });
	await copy.getByRole("button", { name: "Month", exact: true }).click();
	await page.reload();

	// Assert
	await expect(
		picker.locator("option:checked"),
		"Reload restores the active dashboard",
	).toHaveText("Hallway");
	await expect(
		page.locator("main > article").first(),
		"The copy retains first place",
	).toHaveAccessibleName("Work week");
	await expect(copy, "The copy has its own height").toHaveAttribute(
		"data-height",
		"tall",
	);
	await expect(copy, "The color is specific to the copy").toHaveAttribute(
		"data-widget-style",
		/color-mint/,
	);
	await expect(source, "The original still has its own width").toHaveClass(
		/compact/,
	);
	await expect(source, "The original keeps its own color").toHaveAttribute(
		"data-widget-style",
		/color-surface/,
	);
	await expect(
		copy.getByRole("button", { name: "Month", exact: true }),
		"The copy saves its own period",
	).toHaveAttribute("aria-pressed", "true");
	await expect(
		source.getByRole("button", { name: "Week", exact: true }),
		"The original retains its period",
	).toHaveAttribute("aria-pressed", "true");
	await page.goto("/#calendar");
	await expect(
		page.locator("homeos-calendar"),
		"The dedicated page has a single calendar",
	).toHaveCount(1);
	await page.goto("/#overview");
	await picker.selectOption({ label: "Overview" });
	await expect(
		copy,
		"Switching dashboards leaves the first layout intact",
	).toHaveCount(0);
	await expect(source, "The original is still visible").toBeVisible();
	await picker.selectOption({ label: "Hallway" });
	await expect(
		copy,
		"Switching back restores the extra instance",
	).toBeVisible();
});

test("a display validates names, switches, renames and confirms deleting only the chosen dashboard", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 320, height: 760 });
	await page.goto("/#overview");
	const active = page.getByLabel("Active dashboard", { exact: true });
	const selected = active.locator("option:checked");
	await page.getByText("Manage dashboards", { exact: true }).click();
	const title = page.getByLabel("Dashboard name", { exact: true });
	const add = page.getByRole("button", { name: "New dashboard", exact: true });
	await title.fill("  ");
	await add.click();
	await expect(
		page.getByRole("alert").filter({ hasText: /name/ }),
		"Blank names are rejected",
	).toBeVisible();
	await title.fill(" overview ");
	await add.click();
	await expect(
		active.locator("option"),
		"Names are unique ignoring spaces and case",
	).toHaveCount(1);

	// Act
	await title.fill("Kitchen");
	await add.click();
	await title.fill("Entry");
	await page
		.getByRole("button", { name: "Rename dashboard", exact: true })
		.click();
	await page
		.getByRole("button", { name: "Delete dashboard", exact: true })
		.click();
	await page.getByRole("button", { name: "Cancel", exact: true }).click();
	await expect(selected, "Cancel keeps the renamed dashboard").toHaveText(
		"Entry",
	);
	await page
		.getByRole("button", { name: "Delete dashboard", exact: true })
		.click();
	await page
		.getByRole("button", { name: "Confirm delete", exact: true })
		.click();
	await page.reload();

	// Assert
	await expect(
		selected,
		"The remaining dashboard is selected after reload",
	).toHaveText("Overview");
	await expect(
		active.locator("option"),
		"Only the confirmed layout was deleted",
	).toHaveCount(1);
	await expect(
		page.getByRole("button", { name: "Delete dashboard", exact: true }),
		"The only dashboard cannot be removed",
	).toHaveCount(0);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
		"Dashboard controls fit at phone width",
	).toBe(true);
});

test("hiding, removing and resetting copies preserves the source and other dashboard", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#overview");
	await page.getByText("Manage dashboards", { exact: true }).click();
	await page.getByLabel("Dashboard name", { exact: true }).fill("Bedside");
	await page
		.getByRole("button", { name: "New dashboard", exact: true })
		.click();
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByText("Widget appearance", { exact: true }).click();
	const choose = page.getByLabel("Choose widget", { exact: true });
	await choose.selectOption({ label: "Calendar" });
	const add = page.getByRole("button", {
		name: "Duplicate widget",
		exact: true,
	});
	await add.click();
	const calendar = page.getByRole("article", { name: "Calendar", exact: true });
	const copy = page.getByRole("article", {
		name: "Calendar copy 1",
		exact: true,
	});
	const shown = page.getByRole("checkbox", {
		name: "Show Calendar copy 1 on Overview",
		exact: true,
	});

	// Act
	await shown.uncheck();
	await expect(copy, "The copy can be hidden independently").toBeHidden();
	await expect(calendar, "The source stays visible").toBeVisible();
	await page.getByRole("button", { name: "Remove copy", exact: true }).click();
	await page
		.getByRole("button", { name: "Confirm removal", exact: true })
		.click();
	await expect(
		shown,
		"Removal also clears hidden copies from settings",
	).toHaveCount(0);
	await add.click();
	await page.getByRole("button", { name: "Reset layout", exact: true }).click();
	await page.reload();

	// Assert
	await expect(copy, "Layout reset removes extra instances").toHaveCount(0);
	await expect(calendar, "The original survives layout reset").toBeVisible();
	await expect(
		page.getByLabel("Active dashboard", { exact: true }).locator("option"),
		"Layout reset keeps both dashboards",
	).toHaveCount(2);
});

test("blocked storage keeps dashboard edits usable for this session", async ({
	page,
}) => {
	// Arrange
	await page.addInitScript(() =>
		Object.defineProperty(Storage.prototype, "setItem", {
			value() {
				throw new DOMException("Full", "QuotaExceededError");
			},
		}),
	);
	await page.goto("/#overview");
	await page.getByText("Manage dashboards", { exact: true }).click();
	await page.getByLabel("Dashboard name", { exact: true }).fill("Kiosk");

	// Act
	await page
		.getByRole("button", { name: "Copy dashboard", exact: true })
		.click();

	// Assert
	await expect(
		page
			.getByLabel("Active dashboard", { exact: true })
			.locator("option:checked"),
		"The temporary display can switch layouts",
	).toHaveText("Kiosk");
	await expect(
		page.getByText(/Display settings apply until reload/),
		"People know when preferences cannot be saved",
	).toBeVisible();
});

async function openEditor(page: Page) {
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByText("Widget appearance", { exact: true }).click();
	const widget = page.getByLabel("Choose widget", { exact: true });
	await widget.selectOption({ label: "Calendar" });
	await page
		.getByRole("button", { name: "Duplicate widget", exact: true })
		.click();
}

test("pending widget removal stays on the dashboard that requested it", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#overview");
	await openEditor(page);
	await page.getByText("Manage dashboards", { exact: true }).click();
	await page.getByLabel("Dashboard name", { exact: true }).fill("Office");
	await page
		.getByRole("button", { name: "Copy dashboard", exact: true })
		.click();
	await page.getByRole("button", { name: "Remove copy", exact: true }).click();

	// Act
	await page
		.getByLabel("Active dashboard", { exact: true })
		.selectOption({ label: "Overview" });

	// Assert
	await expect(
		page.getByRole("button", { name: "Confirm removal", exact: true }),
		"A pending removal should not transfer to another layout",
	).toHaveCount(0);
	await expect(
		page.getByRole("article", { name: "Calendar copy 1", exact: true }),
		"The other instance is safe",
	).toBeVisible();
});

test("a stale tab cannot overwrite a newly saved dashboard", async ({
	page,
	context,
}) => {
	// Arrange
	await page.goto("/#overview");
	const old = await context.newPage();
	await old.goto("/#overview");
	await old.getByText("Display settings", { exact: true }).click();
	await page.getByText("Manage dashboards", { exact: true }).click();
	await page.getByLabel("Dashboard name", { exact: true }).fill("Kitchen");
	await page
		.getByRole("button", { name: "New dashboard", exact: true })
		.click();

	// Act
	await old
		.getByLabel("Calendar width", { exact: true })
		.selectOption("compact");
	await page.reload();

	// Assert
	await expect(
		page
			.getByLabel("Active dashboard", { exact: true })
			.locator("option:checked"),
		"The newer saved layout survives the older tab's edit",
	).toHaveText("Kitchen");
	await expect(
		old.getByText(/changed in another tab/),
		"The outdated display reports its temporary changes",
	).toBeVisible();
	await old.close();
});

test("a stateless preview shows its single available widget", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({ json: { profile: "Development", calendar: false } }),
	);

	// Act
	await page.goto("/#overview");

	// Assert
	await expect(
		page.getByRole("article", { name: "Import preview", exact: true }),
		"The import form remains available without a calendar",
	).toBeVisible();
	await expect(
		page.getByRole("article"),
		"Unavailable widgets are excluded",
	).toHaveCount(1);
});

test("moving the final copy uses the order on this display even without camera access", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.goto("/#overview");
	await openEditor(page);
	await page.getByText("Panel order", { exact: true }).click();
	const position = page.getByLabel("Calendar copy 1 widget position", {
		exact: true,
	});
	const total = await position.locator("option").count();
	await position.selectOption(String(total));
	await page.unroute("**/api/v1/capabilities");
	await page.reload();
	await page.getByText("Panel order", { exact: true }).click();
	const available = await position.locator("option").count();

	// Act
	await position.selectOption(String(available - 1));
	await page.reload();
	await page.getByText("Panel order", { exact: true }).click();

	// Assert
	expect(available, "This host omits exactly one camera entry").toBe(total - 1);
	await expect(position, "Moving up one visible slot persists").toHaveValue(
		String(available - 1),
	);
});

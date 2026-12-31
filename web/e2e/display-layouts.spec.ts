import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function manage(page: Page) {
	await page.goto("/#overview");
	await page.getByText("Manage dashboards", { exact: true }).click();
}

test("local layouts follow the profile, including across reloads, without publishing", async ({
	page,
}) => {
	// Arrange
	let changed = 0;
	await page.route("**/api/v1/household/layouts/*", async (route) => {
		if (route.request().method() === "PUT") changed++;
		await route.continue();
	});
	await manage(page);
	const select = page.getByLabel("Layout profile", { exact: true });
	await select.selectOption({ label: "Family" });
	const active = page
		.getByLabel("Active dashboard", { exact: true })
		.locator("option:checked");
	await page.getByLabel("Dashboard name", { exact: true }).fill("Breakfast");
	await page
		.getByRole("button", { name: "New dashboard", exact: true })
		.click();

	// Act
	await page
		.getByRole("button", { name: "Delete dashboard", exact: true })
		.click();
	await select.selectOption({ label: "This display" });
	await expect(
		active,
		"The original private display keeps its own selection",
	).toHaveText("Overview");
	await select.selectOption({ label: "Family" });
	await expect(
		page.getByRole("button", { name: "Confirm delete", exact: true }),
		"Returning to the same board starts a new confirmation",
	).toHaveCount(0);
	await page.reload();

	// Assert
	await expect(
		active,
		"Returning to the person restores the last chosen dashboard",
	).toHaveText("Breakfast");
	await expect(
		page.getByText("Family · This display only", { exact: true }),
		"The switcher identifies the current profile and scope",
	).toBeVisible();
	expect(
		changed,
		"Switching profiles must never implicitly publish a library",
	).toBe(0);
});

test("two displays explicitly sync, reject a stale edit and can disconnect without losing private layouts", async ({
	page,
	browser,
	baseURL,
}) => {
	// Arrange
	const other = await browser.newPage({ baseURL: baseURL ?? page.url() });
	try {
		for (const screen of [page, other]) {
			await manage(screen);
			await screen
				.getByLabel("Layout profile", { exact: true })
				.selectOption({ label: "Family" });
		}
		const board = page
			.getByLabel("Active dashboard", { exact: true })
			.locator("option:checked");
		const name = page.getByLabel("Dashboard name", { exact: true });
		await name.fill("Shared plan");
		await page
			.getByRole("button", { name: "New dashboard", exact: true })
			.click();

		// Act
		await page
			.getByRole("button", { name: "Set up sync", exact: true })
			.click();
		await page
			.getByRole("button", { name: "Share layouts", exact: true })
			.click();
		await expect(
			page.getByText("Family · Sync on", { exact: true }),
			"The publisher sees the active link",
		).toBeVisible();
		await other
			.getByRole("button", { name: "Set up sync", exact: true })
			.click();
		await other
			.getByRole("button", { name: "Use shared layouts", exact: true })
			.click();
		await other
			.getByLabel("Active dashboard", { exact: true })
			.selectOption({ label: "Shared plan" });
		await name.fill("Shared plans");
		await page
			.getByRole("button", { name: "Rename dashboard", exact: true })
			.click();
		await expect(
			page.getByRole("status").filter({ hasText: /Up to date/ }),
			"The later revision has reached the hub",
		).toBeVisible();
		await other
			.getByLabel("Dashboard name", { exact: true })
			.fill("Older tab edit");
		await other
			.getByRole("button", { name: "Rename dashboard", exact: true })
			.click();
		await expect(
			other.getByText(/Another screen changed this layout/),
			"Older local drafts cannot silently overwrite a change",
		).toBeVisible();
		await other
			.getByRole("button", { name: "Use hub version", exact: true })
			.click();

		// Assert
		await expect(
			other
				.getByLabel("Active dashboard", { exact: true })
				.locator("option:checked"),
			"Taking the hub version keeps the selected board on this screen",
		).toHaveText("Shared plans");
		await page.reload();
		await expect(
			board,
			"The first screen also keeps its current board",
		).toHaveText("Shared plans");
		await other
			.getByRole("button", { name: "Stop syncing", exact: true })
			.click();
		await expect(
			other
				.getByLabel("Active dashboard", { exact: true })
				.locator("option:checked"),
			"Unlinking returns to this display's private dashboards",
		).toHaveText("Overview");
	} finally {
		await other.close();
	}
});

test("a reload during debounce resumes the edit and another tab honors opt-out", async ({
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
	await manage(page);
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
	await page.getByLabel("Dashboard name", { exact: true }).fill("New plan");

	// Act
	await page
		.getByRole("button", { name: "New dashboard", exact: true })
		.click();
	await page.reload();
	await expect
		.poll(() => updates, "The cached draft is retried after reload")
		.toBe(2);
	const second = await context.newPage();
	await manage(second);
	await second
		.getByRole("button", { name: "Stop syncing", exact: true })
		.click();

	// Assert
	expect(JSON.stringify(boards), "The edit reached the hub").toContain(
		"New plan",
	);
	expect(
		JSON.stringify(boards),
		"No per-display widget preferences travel to the hub",
	).not.toContain("preferences");
	await expect(
		page.getByText("Family · This display only", { exact: true }),
		"An open tab honors another tab's disconnect",
	).toBeVisible();
});

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** Serves one endpoint from a value the test can change, standing in for another screen. */
async function shared(page: Page, url: string, initial: unknown) {
	const state = { value: initial, revision: 1, reads: 0 };
	await page.route(url, (route) => {
		state.reads += 1;
		return route.fulfill({
			headers: { etag: `"${state.revision}"` },
			json: state.value,
		});
	});
	return {
		change(value: unknown) {
			state.value = value;
			state.revision += 1;
		},
		reads: () => state.reads,
	};
}

const rice = {
	name: "Rice",
	serves: 4,
	ingredients: "rice",
	method: "Simmer",
	photo: null,
	favorite: false,
};
const soup = { ...rice, name: "Soup" };

test("an open grocery list shows what another screen added", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	const list = await shared(page, "**/api/v1/household/groceries", [
		{ name: "Oats", done: false },
	]);
	await page.goto("/#groceries");
	await expect(
		page.getByText("Oats"),
		"The list should load before another screen changes it",
	).toBeVisible();

	// Act
	list.change([
		{ name: "Oats", done: false },
		{ name: "Pears", done: false },
	]);
	await page.clock.runFor(11_000);

	// Assert
	await expect(
		page.getByText("Pears"),
		"The addition should appear without a reload",
	).toBeVisible();
});

test("undo is withdrawn once another screen changes the grocery list", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	const list = await shared(page, "**/api/v1/household/groceries", [
		{ name: "Oats", done: false },
	]);
	await page.route("**/api/v1/household/groceries", (route) => {
		if (route.request().method() !== "PUT") return route.fallback();
		list.change(route.request().postDataJSON());
		return route.fulfill({ status: 204, headers: { etag: '"2"' } });
	});
	await page.goto("/#groceries");
	await page.getByRole("checkbox", { name: /Oats/ }).check();
	const undo = page.getByRole("button", { name: "Undo" });
	await expect(undo, "Checking an item should be undoable").toBeEnabled();

	// Act
	list.change([
		{ name: "Oats", done: true },
		{ name: "Pears", done: false },
	]);
	await page.clock.runFor(11_000);

	// Assert
	await expect(
		undo,
		"Undo must not remove what another screen added",
	).toBeDisabled();
});

test("an open meal plan follows other screens but never under an open editor", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	const book = await shared(page, "**/api/v1/household/cookbook", {
		recipes: [rice],
		meals: [],
	});
	await page.goto("/#meals");
	const heading = (name: string) =>
		page.getByRole("heading", { name, level: 3 });
	await expect(heading("Rice"), "The cookbook should load").toBeVisible();

	// Act
	book.change({ recipes: [rice, soup], meals: [] });
	await page.clock.runFor(11_000);

	// Assert
	await expect(
		heading("Soup"),
		"A recipe from another screen should appear",
	).toBeVisible();

	// Act: an open editor keeps the version it was opened from.
	await page.getByRole("button", { name: "Add a recipe" }).click();
	const before = book.reads();
	await page.clock.runFor(30_000);

	// Assert
	expect(
		book.reads(),
		"The cookbook must not move under a draft, or saving would overwrite it",
	).toBe(before);
});

test("an open overview card follows other screens", async ({ page }) => {
	// Arrange
	await page.clock.install();
	const list = await shared(page, "**/api/v1/household/groceries", [
		{ name: "Oats", done: false },
	]);
	await page.goto("/");
	const card = page.getByRole("article", { name: "Groceries left" });
	await expect(card, "The card should load").toContainText("1 left to buy");

	// Act
	list.change([
		{ name: "Oats", done: false },
		{ name: "Pears", done: false },
	]);
	await page.clock.runFor(11_000);

	// Assert
	await expect(card, "The count should follow the list").toContainText(
		"2 left to buy",
	);
});

test("an open calendar shows an appointment another screen saved", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	const agenda = await shared(page, "**/api/v1/calendar/agenda?*", []);
	await page.goto("/#calendar");
	await expect(
		page.getByText("No events in this period."),
		"The empty week should load",
	).toBeVisible();

	// Act
	agenda.change([
		{
			id: "kite",
			name: "Kite parade",
			person: "Family",
			time: null,
			occurrence: "2028-02-29",
			readOnly: false,
		},
	]);
	await page.clock.runFor(11_000);

	// Assert
	await expect(
		page.getByText("Kite parade"),
		"The new appointment should appear without a reload",
	).toBeVisible();
});

async function installAsLocal(page: Page) {
	await page.clock.install({ time: new Date(2028, 2, 1, 23, 59, 55) });
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({ json: { profile: "Local", calendar: true, owners: [] } }),
	);
}

test("a calendar left open past midnight moves to the new day", async ({
	page,
}) => {
	// Arrange
	await installAsLocal(page);
	await page.goto("/#calendar");
	const date = page.getByLabel("Go to date");
	await expect(date, "The calendar should open on today").toHaveValue(
		"2028-03-01",
	);

	// Act
	await page.clock.runFor(20_000);

	// Assert
	await expect(date, "Today should move on at midnight").toHaveValue(
		"2028-03-02",
	);
});

test("a day chosen on purpose survives midnight", async ({ page }) => {
	// Arrange
	await installAsLocal(page);
	await page.goto("/#chores");
	const date = page.getByLabel("Chore date");
	await date.fill("2028-02-10");

	// Act
	await page.clock.runFor(20_000);

	// Assert
	await expect(
		date,
		"Browsing another day should not be interrupted",
	).toHaveValue("2028-02-10");
});

test("chores left open past midnight move to the new day", async ({ page }) => {
	// Arrange
	await installAsLocal(page);
	await page.goto("/#chores");
	const date = page.getByLabel("Chore date");
	await expect(date, "Chores should open on today").toHaveValue("2028-03-01");

	// Act
	await page.clock.runFor(20_000);

	// Assert
	await expect(date, "Today should move on at midnight").toHaveValue(
		"2028-03-02",
	);
});

test("a meal week left open past midnight moves to the new day", async ({
	page,
}) => {
	// Arrange
	await installAsLocal(page);
	await shared(page, "**/api/v1/household/cookbook", {
		recipes: [],
		meals: [],
	});
	await page.goto("/#meals");
	await expect(
		page.getByText(/Wed, Mar 1 –/),
		"The week should start today",
	).toBeVisible();

	// Act
	await page.clock.runFor(20_000);

	// Assert
	await expect(
		page.getByText(/Thu, Mar 2 –/),
		"The week should start on the new day",
	).toBeVisible();
});

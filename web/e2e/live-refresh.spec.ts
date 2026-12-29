import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** A request the fake clock triggered needs real time to reach the route. */
async function settle(page: Page) {
	await page.evaluate(
		() =>
			new Promise((done) => {
				const channel = new MessageChannel();
				channel.port1.onmessage = done;
				channel.port2.postMessage(null);
			}),
	);
	await new Promise((done) => setTimeout(done, 500));
}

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

	await settle(page);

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

const chore = {
	id: "dishes",
	name: "Dishes",
	person: "Family",
	points: 1,
	completed: true,
};

/** Fails every read of one endpoint until told to recover. */
async function flaky(page: Page, url: string, value: unknown) {
	const state = { broken: true, reads: 0 };
	await page.route(url, (route) => {
		state.reads += 1;
		return state.broken
			? route.fulfill({ status: 503 })
			: route.fulfill({ headers: { etag: '"1"' }, json: value });
	});
	return {
		set(broken: boolean) {
			state.broken = broken;
		},
		reads: () => state.reads,
	};
}

test("an undo left open over midnight is withdrawn", async ({ page }) => {
	// Arrange
	await installAsLocal(page);
	await shared(page, "**/api/v1/household/chores/agenda?*", [chore]);
	await page.goto("/#chores");
	await page.getByRole("button", { name: /Undo.*Dishes/ }).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog, "Undo should ask for confirmation").toBeVisible();

	// Act
	await page.clock.runFor(20_000);

	// Assert
	await expect(
		dialog,
		"The confirmation must not carry yesterday's chore into today",
	).toBeHidden();
});

test("a refresh never moves focus onto a different grocery", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	const item = (name: string) => ({ name, done: false });
	const list = await shared(page, "**/api/v1/household/groceries", [
		item("Oats"),
		item("Pears"),
		item("Milk"),
	]);
	await page.goto("/#groceries");
	const remove = page.getByRole("button", { name: "Delete Pears" });
	await remove.focus();

	// Act
	list.change([item("Pears"), item("Milk")]);
	await page.clock.runFor(11_000);
	await expect(
		page.getByText("Oats"),
		"The refresh should have arrived",
	).toBeHidden();

	// Assert
	await expect(
		remove,
		"Enter must still act on the item the person chose",
	).toBeFocused();
});

test("a refresh never moves focus onto a different appointment", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	const event = (id: string, name: string) => ({
		id,
		name,
		person: "Family",
		time: null,
		occurrence: "2028-02-29",
		readOnly: false,
	});
	const agenda = await shared(page, "**/api/v1/calendar/agenda?*", [
		event("kite", "Kite parade"),
	]);
	await page.goto("/#calendar");
	const kite = page.getByRole("button", { name: /Kite parade/ }).first();
	await kite.focus();

	// Act
	agenda.change([event("dentist", "Dentist"), event("kite", "Kite parade")]);
	await page.clock.runFor(11_000);
	await expect(
		page.getByText("Dentist"),
		"The refresh should have arrived",
	).toBeVisible();

	// Assert
	await expect(kite, "Focus should stay on the chosen event").toBeFocused();
});

for (const screen of [
	{
		route: "chores",
		url: "**/api/v1/household/chores/agenda?*",
		value: [],
		retry: "Retry",
	},
	{
		route: "rewards",
		url: "**/api/v1/household/rewards?*",
		value: { balance: 0, rewards: [], history: [] },
		retry: "Retry rewards",
	},
	{
		route: "calendar",
		url: "**/api/v1/calendar/agenda?*",
		value: [],
		retry: "Retry calendar",
	},
]) {
	test(`${screen.route} that failed to load stays still and recovers`, async ({
		page,
	}) => {
		// Arrange
		await page.clock.install();
		const source = await flaky(page, screen.url, screen.value);
		await page.goto(`/#${screen.route}`);
		const retry = page.getByRole("button", { name: screen.retry, exact: true });
		await retry.focus();
		const reads = source.reads();

		// Act
		await page.clock.runFor(21_000);

		// Assert
		await expect
			.poll(source.reads, { message: "It should keep trying" })
			.toBeGreaterThan(reads);
		await expect(
			retry,
			"A background attempt must not take away the Retry button",
		).toBeFocused();

		// Act
		source.set(false);
		await page.clock.runFor(11_000);

		// Assert
		await expect(
			retry,
			"A successful background attempt should clear the error",
		).toBeHidden();
	});
}

test("overview does not show yesterday's dinner under today's title", async ({
	page,
}) => {
	// Arrange
	await installAsLocal(page);
	let broken = false;
	await page.route("**/api/v1/household/cookbook", (route) =>
		broken
			? route.fulfill({ status: 503 })
			: route.fulfill({
					json: {
						recipes: [],
						meals: [{ day: "2028-03-01", name: "Rice", portions: 4 }],
					},
				}),
	);
	await page.goto("/");
	const card = page.getByRole("article", { name: "Tonight's dinner" });
	await expect(card, "Tonight's dinner should load").toContainText("Rice");

	// Act
	broken = true;
	await page.clock.runFor(20_000);

	// Assert
	await expect(card, "An old day's figures must not remain").toContainText(
		"Summary unavailable",
	);
});

test("a balance that fails to refresh keeps its last value", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	let broken = false;
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Development", calendar: true, owners: ["Alex"] },
		}),
	);
	await page.route("**/api/v1/household/rewards?*", (route) =>
		broken && route.request().url().includes("Alex")
			? route.fulfill({ status: 503 })
			: route.fulfill({
					json: { balance: broken ? 8 : 7, rewards: [], history: [] },
				}),
	);
	await page.goto("/#rewards");
	const alex = page.getByRole("button", { name: /Alex/ });
	await expect(alex, "The balance should load").toContainText("7");

	// Act
	broken = true;
	await page.clock.runFor(11_000);

	// Assert
	await expect(
		page.getByRole("button", { name: /Family/ }),
		"The refreshed balances should have arrived",
	).toContainText("8");
	await expect(alex, "A failed request must not read as zero").toContainText(
		"7",
	);
});

test("a hidden page does not poll", async ({ page }) => {
	// Arrange
	await page.clock.install();
	const list = await shared(page, "**/api/v1/household/groceries", []);
	await page.goto("/#groceries");
	await expect.poll(list.reads, { message: "The list should load" }).toBe(1);

	// Act
	await page.evaluate(() =>
		Object.defineProperty(document, "hidden", { get: () => true }),
	);
	await page.clock.runFor(30_000);

	await settle(page);

	// Assert
	expect(list.reads(), "A hidden page should stay quiet").toBe(1);
});

test("an open rename keeps the list it was opened from", async ({ page }) => {
	// Arrange
	await page.clock.install();
	const list = await shared(page, "**/api/v1/household/groceries", [
		{ name: "Oats", done: false },
	]);
	await page.goto("/#groceries");
	await page.getByRole("button", { name: "Edit Oats" }).click();
	const reads = list.reads();

	// Act
	await page.clock.runFor(30_000);

	await settle(page);

	// Assert
	expect(list.reads(), "An open rename should pause the refresh").toBe(reads);
});

test("returning to a day after a slow one shows the failure, not an empty day", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	let broken = false;
	await page.route("**/api/v1/household/chores/agenda?*", (route) => {
		// The other day never answers, so the person leaves before it loads.
		if (route.request().url().includes("2028-02-10")) return;
		return broken
			? route.fulfill({ status: 503 })
			: route.fulfill({ json: [] });
	});
	await page.goto("/#chores");
	const date = page.getByLabel("Chore date");
	await expect(
		page.getByText("No chores scheduled"),
		"The first day should load",
	).toBeVisible();

	// Act
	const slow = page.waitForRequest(/2028-02-10/);
	await date.fill("2028-02-10");
	await slow;
	broken = true;
	await date.fill("2028-02-29");

	// Assert
	await expect(
		page.getByRole("button", { name: "Retry", exact: true }),
		"A day that failed must not read as having no chores",
	).toBeVisible();
});

test("a calendar hidden behind another screen does not poll", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	const agenda = await shared(page, "**/api/v1/calendar/agenda?*", []);
	await page.goto("/");
	await expect
		.poll(agenda.reads, { message: "The calendar should load" })
		.toBe(1);
	await page.goto("/#groceries");

	// Act
	await page.clock.runFor(30_000);
	await settle(page);

	// Assert
	expect(agenda.reads(), "A hidden calendar should stay quiet").toBe(1);
});

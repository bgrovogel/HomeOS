import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { parseAgenda } from "./contract";

test("preview, accessibility and recovery on a narrow display", async ({
	page,
}) => {
	await page.setViewportSize({ width: 375, height: 740 });
	await page.goto("/");
	await page.getByLabel("Reference date").fill("2028-02-29");
	const button = page.getByRole("button", { name: "Preview dates" });
	await button.click();
	await expect(page.getByRole("status")).toHaveText(
		"Feb 22, 2028 – May 31, 2028",
	);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
	expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
	await page.route(
		"**/api/v1/calendar/window?*",
		(route) => route.fulfill({ status: 503 }),
		{
			times: 1,
		},
	);
	await button.click();
	await expect(page.getByRole("status")).toContainText("try again");
	await button.click();
	await expect(page.getByRole("status")).toContainText("May 31");
});

for (const [width, height] of [
	[1280, 800],
	[800, 1280],
	[1024, 600],
] as const) {
	test.describe(`Pi kiosk viewport ${width}x${height}`, () => {
		test.use({ hasTouch: true, viewport: { width, height } });
		test("offers touch targets and survives a malformed response", async ({
			page,
		}) => {
			// Arrange
			await page.goto("/");
			const date = page.getByLabel("Reference date");
			const button = page.getByRole("button", { name: "Preview dates" });
			await date.fill("2028-02-29");
			await page.route(
				"**/api/v1/calendar/window?*",
				(route) => route.fulfill({ json: { start: "invalid" } }),
				{ times: 1 },
			);
			// Act
			await button.tap();
			// Assert
			await expect(page.getByRole("status")).toContainText("try again");
			for (const control of [button, date]) {
				await expect(control).toBeInViewport({ ratio: 1 });
				const box = await control.boundingBox();
				expect(box?.height).toBeGreaterThanOrEqual(44);
				expect(box?.width).toBeGreaterThanOrEqual(44);
			}
			await button.tap();
			await expect(page.getByRole("status")).toContainText("May 31");
		});
	});
}

test("agenda matches legacy filtering, ordering and recurrence on synthetic events", async ({
	page,
	request,
}) => {
	// Arrange: isolate the two legacy pure functions without starting the dashboard.
	const html = readFileSync("../Household.html", "utf8");
	const start = html.indexOf("function repeatsOn(");
	const end = html.indexOf("function calendarMode(", start);
	expect(start).toBeGreaterThan(0);
	expect(end).toBeGreaterThan(start);
	await page.addScriptTag({
		content: `
 const db={events:[
 {id:"practice",name:"Practice",person:"Alex",time:"16:30",day:"2028-02-28",repeat:"daily",until:"2028-03-01",skip:["2028-02-29"]},
 {id:"lesson",name:"Lesson",person:"Sam",time:"09:00",day:"2028-02-29"}
 ]};
 const info={external:[{id:"holiday",name:"Holiday",person:"Family",time:"",day:"2028-02-29",remote:true}]};
 ${html.slice(start, end)}
 window.legacyAgenda=owner=>["2028-02-28","2028-02-29","2028-03-01"].flatMap(key=>eventsFor(key,owner).map(e=>({
 id:e.id,name:e.name,person:e.person,time:e.time?e.time+":00":null,occurrence:key,readOnly:!!e.remote
 })));
 `,
	});
	for (const owner of ["Everyone", "Alex", "Sam", "Guest"]) {
		const expected = await page.evaluate(
			(person) =>
				(
					window as Window & { legacyAgenda?: (o: string) => unknown }
				).legacyAgenda?.(person),
			owner,
		);
		// Act
		const response = await request.get("/api/v1/calendar/agenda", {
			params: { owner, day: "2028-02-28", days: 3 },
		});
		// Assert
		expect(response.ok()).toBe(true);
		expect(parseAgenda(await response.json())).toEqual(expected);
	}
});

test.describe("calendar navigation", () => {
	test.use({
		hasTouch: true,
		viewport: { width: 800, height: 1280 },
		timezoneId: "America/Chicago",
	});
	test("filters, remembers display preferences and navigates month ends", async ({
		page,
	}) => {
		// Arrange
		await page.goto("/");
		const calendar = page.getByRole("region", { name: "Family calendar" });
		const selected = calendar.getByLabel("Selected date");
		// Act
		await calendar.getByRole("button", { name: "Month", exact: true }).tap();
		await selected.fill("2028-01-31");
		await calendar.getByRole("button", { name: "Next period" }).press("Enter");
		// Assert
		await expect(selected).toHaveValue("2028-02-29");
		await expect(calendar.locator("[data-date]")).toHaveCount(42);
		await expect(calendar.getByText("Lesson", { exact: true })).toBeVisible();
		await calendar.getByLabel("Profile").selectOption("Alex");
		await expect(calendar.getByText("Lesson", { exact: true })).toHaveCount(0);
		await expect(calendar.getByText("Holiday", { exact: true })).toBeVisible();
		await calendar.getByLabel("Start on Monday").check();
		await expect(calendar.locator("[data-date]").first()).toHaveAttribute(
			"data-date",
			"2028-01-31",
		);
		await page.reload();
		await expect(calendar.getByLabel("Profile")).toHaveValue("Alex");
		await expect(calendar.getByLabel("Start on Monday")).toBeChecked();
		await expect(calendar.locator("[data-date]")).toHaveCount(42);
		await calendar.getByRole("button", { name: "Day", exact: true }).tap();
		await expect(calendar.locator("[data-date]")).toHaveCount(1);
		await expect(calendar.getByText("Holiday", { exact: true })).toBeVisible();
	});
});

test("agenda shows the weekday and recovers after a failed request", async ({
	page,
}) => {
	// Arrange
	await page.route(
		"**/api/v1/calendar/agenda?*",
		(route) => route.fulfill({ status: 503 }),
		{ times: 1 },
	);
	// Act
	await page.goto("/");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	await calendar.getByRole("button", { name: "Retry calendar" }).click();
	// Assert
	await expect(calendar.getByText("Holiday", { exact: true })).toBeVisible();
	await expect(
		calendar.locator("[data-date]").first().locator("time"),
	).toHaveText("Sun, Feb 27, 2028", { timeout: 1500 });
});

test("edits one occurrence independently and rejects stale saves", async ({
	page,
	request,
}) => {
	// Arrange
	await page.goto("/");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	const dialog = page.getByRole("dialog");
	const edit = calendar.getByRole("button", { name: "Edit Reading" });
	page.on("dialog", (dialog) => dialog.accept());
	// Act
	await calendar.getByRole("button", { name: "New event" }).click();
	await dialog.getByLabel("Event name").fill("Reading");
	await dialog.getByRole("combobox", { name: "Repeat" }).selectOption("Daily");
	await dialog.getByLabel("Through").fill("2028-03-01");
	await dialog.getByRole("button", { name: "Save" }).click();
	// Assert
	await expect(edit).toHaveCount(2);
	await expect(
		calendar
			.locator('[data-date="2028-02-29"]')
			.getByRole("button", { name: "Edit Reading" }),
	).toBeVisible();
	await edit.first().click();
	await dialog.getByLabel("Event name").fill("Story time");
	await dialog.getByRole("button", { name: "Save" }).click();
	await expect(edit).toHaveCount(1);
	await edit.click();
	await dialog.getByLabel("Apply to").selectOption("series");
	await dialog.getByRole("button", { name: "Delete" }).click();
	await expect(edit).toHaveCount(0);
	const detached = calendar.getByRole("button", { name: "Edit Story time" });
	await detached.click();
	const agenda = await request.get("/api/v1/calendar/agenda?day=2028-02-29");
	const item = parseAgenda(await agenda.json()).find(
		(entry) => entry.name === "Story time",
	);
	const url = "/api/v1/calendar/appointments/" + item?.id;
	const current = await request.get(url);
	const other = await request.put(url, {
		headers: { "If-Match": current.headers().etag ?? "" },
		data: { ...(await current.json()), name: "Updated elsewhere" },
	});
	expect(other.ok()).toBe(true);
	await dialog.getByRole("button", { name: "Save" }).click();
	await expect(dialog.getByRole("alert")).toContainText("changed");
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await calendar
		.getByRole("button", { name: "Edit Updated elsewhere" })
		.click();
	await dialog.getByRole("button", { name: "Delete" }).click();
	await expect(
		calendar.getByText("Updated elsewhere", { exact: true }),
	).toHaveCount(0);
});

for (const profile of ["Cloud", "Local", "Hybrid"]) {
	test(`${profile} honors host capabilities without exposing demo profiles`, async ({
		page,
	}) => {
		// Arrange
		await page.route("**/api/v1/capabilities", (route) =>
			route.fulfill({ json: { profile, calendar: profile !== "Cloud" } }),
		);
		await page.route("**/api/v1/calendar/agenda?*", (route) =>
			route.fulfill({ json: [] }),
		);
		// Act
		await page.goto("/");
		// Assert
		await expect(
			page.getByText(profile + " mode", { exact: true }),
		).toBeVisible();
		await expect(page.getByText(/Sample events/)).toHaveCount(0);
		if (profile === "Cloud") {
			await expect(
				page.getByRole("region", { name: "Family calendar" }),
			).toHaveCount(0);
		} else {
			await page.getByRole("button", { name: "New event" }).click();
			await expect(page.getByRole("dialog")).toContainText("stored locally");
			await expect(page.getByRole("option", { name: "Alex" })).toHaveCount(0);
		}
	});
}

test("shows a stale feed warning without hiding cached events", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/calendar/feeds", (route) =>
		route.fulfill({ json: [{ owner: "Family", stale: true }] }),
	);
	// Act
	await page.goto("/");
	// Assert
	await expect(
		page.getByText("Family calendar may be out of date."),
	).toBeVisible({ timeout: 1800 });
	await expect(page.getByText("Holiday", { exact: true })).toBeVisible();
});

test("links a read-only sample calendar and removes only that connection", async ({
	page,
}) => {
	// Arrange
	await page.goto("/");
	await page
		.getByText("Calendar subscriptions", { exact: true })
		.click({ timeout: 3000 });
	const calendar = page.getByRole("region", { name: "Family calendar" });
	const appointment = calendar.getByText("Sample appointment", { exact: true });
	// Act
	await page.getByLabel("Calendar owner").fill("Jordan");
	await page.getByRole("button", { name: "Link sample calendar" }).click();
	// Assert
	await expect(appointment).toBeVisible();
	await expect(
		calendar.getByRole("button", { name: /Edit Sample appointment/ }),
	).toHaveCount(0);
	await calendar.getByLabel("Profile").selectOption("Sam");
	await expect(appointment).toHaveCount(0);
	await calendar.getByLabel("Profile").selectOption("Jordan");
	await expect(appointment).toBeVisible();
	page.once("dialog", (d) => d.accept());
	await page.reload();
	await expect(calendar.getByLabel("Profile")).toHaveValue("Jordan", {
		timeout: 1500,
	});
	await page.getByText("Calendar subscriptions", { exact: true }).click();
	await page.getByRole("button", { name: "Remove Google for Jordan" }).click();
	await expect(calendar.getByLabel("Profile")).toHaveValue("Everyone");
	await expect(appointment).toHaveCount(0);
	await expect(calendar.getByText("Holiday", { exact: true })).toBeVisible();
});

test("date input and navigation stay in sync within a single render", async ({
	page,
}) => {
	// Arrange
	await page.goto("/");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	await calendar.getByRole("button", { name: "Month", exact: true }).click();
	await expect(calendar.locator("[data-date]")).toHaveCount(42);
	const selected = calendar.getByLabel("Selected date");
	// Act
	await selected.evaluate((element) => {
		const input = element as HTMLInputElement;
		input.value = "2028-01-31";
		input.dispatchEvent(new Event("change", { bubbles: true }));
		input
			.closest("section")
			?.querySelector<HTMLButtonElement>('[aria-label="Next period"]')
			?.click();
	});
	// Assert
	await expect(selected).toHaveValue("2028-02-29", { timeout: 1500 });
});

test("local calendar uses staged household names in filters and editing", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, owners: ["Chris"] },
		}),
	);
	// Act
	await page.goto("/");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	// Assert
	await expect(calendar).toBeVisible({ timeout: 2000 });
	await calendar.getByLabel("Profile").selectOption("Chris");
	await calendar.getByRole("button", { name: "New event" }).click();
	await expect(
		page
			.getByRole("dialog")
			.getByRole("combobox", { name: "For", exact: true }),
	).toHaveValue("Chris");
});
test("screen order survives reload and keeps the date draft", async ({
	page,
}) => {
	// Arrange
	await page.goto("/");
	const input = page.getByLabel("Reference date");
	await input.fill("2028-02-29");
	const move = page.getByRole("button", { name: "Calendar first" });
	// Act
	await move.press("Enter", { timeout: 3000 });
	// Assert
	await expect(input).toHaveValue("2028-02-29");
	await expect(page.locator("main > article").first()).toHaveAccessibleName(
		"Calendar",
	);
	await page.reload();
	await expect(page.locator("main > article").first()).toHaveAccessibleName(
		"Calendar",
	);
	await page.getByRole("button", { name: "Import preview first" }).click();
	await expect(page.locator("main > article").first()).toHaveAccessibleName(
		"Import preview",
	);
});

test("screen display settings survive reload and stay usable on a narrow display", async ({
	page,
	browser,
}) => {
	// Arrange
	await page.setViewportSize({ width: 1024, height: 600 });
	await page.goto("/");
	const calendar = page.getByRole("article", { name: "Calendar" });
	await page.getByText("Display settings", { exact: true }).click();
	const originalWidth = (await calendar.boundingBox())?.width ?? 0;
	// Act
	await page
		.getByLabel("Theme", { exact: true })
		.selectOption("light", { timeout: 3000 });
	await page.getByLabel("Calendar width").selectOption("compact");
	await page.reload();
	// Assert
	await expect(page.locator("main")).toHaveAttribute("data-theme", "light");
	await expect(page.getByLabel("Calendar width")).toHaveValue("compact");
	expect((await calendar.boundingBox())?.width).toBeLessThan(originalWidth);
	await page.setViewportSize({ width: 375, height: 740 });
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
	expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
	const otherScreen = await browser.newContext();
	try {
		const otherPage = await otherScreen.newPage();
		await otherPage.goto(page.url());
		await expect(otherPage.getByLabel("Theme", { exact: true })).toHaveValue(
			"dark",
		);
		await expect(otherPage.getByLabel("Calendar width")).toHaveValue("full");
	} finally {
		await otherScreen.close();
	}
});

test("display settings remain usable when browser storage is blocked", async ({
	page,
}) => {
	// Arrange
	await page.addInitScript(() => {
		Object.defineProperty(window, "localStorage", {
			get() {
				throw new DOMException("Storage access denied", "SecurityError");
			},
		});
	});
	await page.goto("/");
	// Act
	await page.getByText("Display settings", { exact: true }).press("Enter");
	await page.getByLabel("Theme", { exact: true }).selectOption("light");
	// Assert
	await expect(page.locator("main")).toHaveAttribute("data-theme", "light");
	await expect(
		page.getByText("Display settings apply until reload."),
	).toBeVisible();
});

test("dashboard navigation supports deep links, history and preserved drafts", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#import");
	const date = page.getByLabel("Reference date");
	await date.fill("2028-02-29");
	const navigation = page.getByRole("navigation", { name: "Dashboard" });
	// Act
	await navigation
		.getByRole("link", { name: "Calendar", exact: true })
		.click({ timeout: 3000 });
	// Assert
	await expect(page).toHaveURL(/#calendar$/);
	await expect(
		navigation.getByRole("link", { name: "Calendar", exact: true }),
	).toHaveAttribute("aria-current", "page");
	await expect(date).toBeHidden();
	await page.goBack();
	await expect(date).toHaveValue("2028-02-29");
	await page.goto("/#settings");
	await expect(
		page.getByText("Display settings", { exact: true }),
	).toBeVisible();
});

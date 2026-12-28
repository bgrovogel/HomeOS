import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./e2e/fixtures";
import { parseAgenda } from "./src/features/calendar/contract";

test("preview, accessibility and recovery on a narrow display", async ({
	page,
}) => {
	await page.setViewportSize({ width: 375, height: 740 });
	await page.goto("/#import");
	await page.getByLabel("Reference date").fill("2028-02-29");
	const button = page.getByRole("button", { name: "Preview dates" });
	await button.click();
	await expect(
		page.getByRole("status"),
		"Import preview should show the inclusive leap-day date window",
	).toHaveText("Feb 22, 2028 – May 31, 2028");
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
		"The preview should fit the phone without horizontal scrolling",
	).toBe(true);
	expect(
		(await new AxeBuilder({ page }).analyze()).violations,
		"The phone preview should pass the automated accessibility scan",
	).toEqual([]);
	await page.route(
		"**/api/v1/calendar/window?*",
		(route) => route.fulfill({ status: 503 }),
		{
			times: 1,
		},
	);
	await button.click();
	await expect(
		page.getByRole("status"),
		"An unavailable calendar window request should offer a retry",
	).toContainText("try again");
	await button.click();
	await expect(
		page.getByRole("status"),
		"Retrying the calendar window request should show the recovered date",
	).toContainText("May 31");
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
			await page.goto("/#import");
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
			await expect(
				page.getByRole("status"),
				"A malformed calendar response should offer retry on the kiosk",
			).toContainText("try again");
			for (const control of [button, date]) {
				await expect(
					control,
					"The control should be entirely inside the kiosk viewport",
				).toBeInViewport({ ratio: 1 });
				const box = await control.boundingBox();
				expect(
					box?.height,
					"Kiosk controls should be at least 44 CSS pixels tall",
				).toBeGreaterThanOrEqual(44);
				expect(
					box?.width,
					"Kiosk controls should be at least 44 CSS pixels wide",
				).toBeGreaterThanOrEqual(44);
			}
			await button.tap();
			await expect(
				page.getByRole("status"),
				"The kiosk should show the date range after retry",
			).toContainText("May 31");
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
	expect(
		start,
		"The legacy fixture should contain the start of the calendar helper",
	).toBeGreaterThan(0);
	expect(
		end,
		"The legacy calendar helper should end after its start marker",
	).toBeGreaterThan(start);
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
					window as Window & { legacyAgenda?: (owner: string) => unknown }
				).legacyAgenda?.(person),
			owner,
		);
		// Act
		const response = await request.get("/api/v1/calendar/agenda", {
			params: { owner, day: "2028-02-28", days: 3 },
		});
		// Assert
		expect(
			response.ok(),
			"The agenda endpoint should accept each synthetic day and owner combination",
		).toBe(true);
		// Other specs share the preview API, so compare only the events seeded above.
		const seeded = parseAgenda(await response.json()).filter((item) =>
			["practice", "lesson", "holiday"].includes(item.id),
		);
		expect(
			seeded,
			"The new agenda should match legacy filtering, recurrence, and ordering",
		).toEqual(expected);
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
		await expect(
			selected,
			"Advancing one month from January 31 should select leap day",
		).toHaveValue("2028-02-29");
		await expect(
			calendar.locator("[data-date]"),
			"Month view should render six full weeks",
		).toHaveCount(42);
		await expect(
			calendar.getByText("Lesson", { exact: true }),
			"The unfiltered month should show the lesson",
		).toBeVisible();
		await calendar.getByLabel("Profile").selectOption("Alex");
		await expect(
			calendar.getByText("Lesson", { exact: true }),
			"The Alex filter should hide the other profile's lesson",
		).toHaveCount(0);
		await expect(
			calendar.getByText("Holiday", { exact: true }),
			"The Alex filter should retain the shared holiday",
		).toBeVisible();
		await calendar.getByLabel("Start on Monday").check();
		await expect(
			calendar.locator("[data-date]").first(),
			"Monday-first month view should start its grid on January 31",
		).toHaveAttribute("data-date", "2028-01-31");
		await page.reload();
		await expect(
			calendar.getByLabel("Profile"),
			"The chosen owner should survive reload",
		).toHaveValue("Alex");
		await expect(
			calendar.getByLabel("Start on Monday"),
			"The Monday-first preference should survive reload",
		).toBeChecked();
		await expect(
			calendar.locator("[data-date]"),
			"The restored month view should retain its six-week grid",
		).toHaveCount(42);
		await calendar.getByRole("button", { name: "Day", exact: true }).tap();
		await expect(
			calendar.locator("[data-date]"),
			"Day view should show only the selected date",
		).toHaveCount(1);
		await expect(
			calendar.getByText("Holiday", { exact: true }),
			"The shared holiday should be visible in day view",
		).toBeVisible();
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
	await expect(
		calendar.getByText("Holiday", { exact: true }),
		"The agenda should recover the holiday after the failed request",
	).toBeVisible();
	await expect(
		calendar.locator("[data-date]").first().locator("time"),
		"The first day of the week should show the weekday and full date",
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
	await expect(
		edit,
		"The recurring reading appointment should initially have two visible occurrences",
	).toHaveCount(2);
	await expect(
		calendar
			.locator('[data-date="2028-02-29"]')
			.getByRole("button", { name: "Edit Reading" }),
		"February 29 should show the original occurrence before it is detached",
	).toBeVisible();
	await edit.first().click();
	await dialog.getByLabel("Event name").fill("Story time");
	await dialog.getByRole("button", { name: "Save" }).click();
	await expect(
		edit,
		"Renaming the detached occurrence should leave one occurrence with the original title",
	).toHaveCount(1);
	await edit.click();
	await dialog.getByLabel("Apply to").selectOption("series");
	await dialog.getByRole("button", { name: "Delete" }).click();
	await expect(
		edit,
		"Removing the series should clear the remaining reading occurrence",
	).toHaveCount(0);
	const detached = calendar.getByRole("button", { name: "Edit Story time" });
	await detached.click();
	await expect(
		dialog.getByLabel("Event name"),
		"The editor must load the original version before the simulated concurrent edit",
	).toHaveValue("Story time");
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
	expect(
		other.ok(),
		"The simulated concurrent update should reach the server",
	).toBe(true);
	await dialog.getByRole("button", { name: "Save" }).click();
	await expect(
		dialog.getByRole("alert"),
		"The editor should explain that the displayed appointment version has changed",
	).toContainText("changed");
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await calendar
		.getByRole("button", { name: "Edit Updated elsewhere" })
		.click();
	await dialog.getByRole("button", { name: "Delete" }).click();
	await expect(
		calendar.getByText("Updated elsewhere", { exact: true }),
		"The attempt to overwrite a concurrent change should leave the current calendar view intact",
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
			"The preview should show the selected hosting profile",
		).toBeVisible();
		await expect(
			page.getByText(/Sample events/),
			"Non-development profiles should hide demo-event messaging",
		).toHaveCount(0);
		if (profile === "Cloud") {
			await expect(
				page.getByRole("region", { name: "Family calendar" }),
				"The stateless Cloud profile should hide the family calendar",
			).toHaveCount(0);
		} else {
			await page.getByRole("button", { name: "New event" }).click();
			await expect(
				page.getByRole("dialog"),
				"The appointment editor should explain where records are stored",
			).toContainText("stored locally");
			await expect(
				page.getByRole("option", { name: "Alex" }),
				"A persistent profile should exclude synthetic people",
			).toHaveCount(0);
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
		"A failed refresh should mark the cached family calendar stale",
	).toBeVisible({ timeout: 1800 });
	await expect(
		page.getByText("Holiday", { exact: true }),
		"A stale calendar should retain its last successful events",
	).toBeVisible();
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
	await expect(
		appointment,
		"The linked feed should show its imported appointment",
	).toBeVisible();
	await expect(
		calendar.getByRole("button", { name: /Edit Sample appointment/ }),
		"Imported feed appointments should have no edit button",
	).toHaveCount(0);
	await calendar.getByLabel("Profile").selectOption("Sam");
	await expect(
		appointment,
		"The imported appointment should respect the owner filter",
	).toHaveCount(0);
	await calendar.getByLabel("Profile").selectOption("Jordan");
	await expect(
		appointment,
		"Returning to the linked owner should restore the appointment",
	).toBeVisible();
	page.once("dialog", (confirmation) => confirmation.accept());
	await page.reload();
	await expect(
		calendar.getByLabel("Profile"),
		"The selected feed owner should remain active after link creation",
	).toHaveValue("Jordan", {
		timeout: 1500,
	});
	await page.getByText("Calendar subscriptions", { exact: true }).click();
	await page.getByRole("button", { name: "Remove Google for Jordan" }).click();
	await expect(
		calendar.getByLabel("Profile"),
		"Removing the selected feed owner should fall back to Everyone",
	).toHaveValue("Everyone");
	await expect(
		appointment,
		"Removing the feed should clear its imported appointment",
	).toHaveCount(0);
	await expect(
		calendar.getByText("Holiday", { exact: true }),
		"Unlinking one feed should leave unrelated holidays visible",
	).toBeVisible();
});

test("date input and navigation stay in sync within a single render", async ({
	page,
}) => {
	// Arrange
	await page.goto("/");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	await calendar.getByRole("button", { name: "Month", exact: true }).click();
	await expect(
		calendar.locator("[data-date]"),
		"The month grid should render before testing same-frame updates",
	).toHaveCount(42);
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
	await expect(
		selected,
		"A date input change followed by navigation should use the changed date",
	).toHaveValue("2028-02-29", { timeout: 1500 });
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
	await expect(
		calendar,
		"The local staged preview should expose the calendar",
	).toBeVisible({ timeout: 2000 });
	await calendar.getByLabel("Profile").selectOption("Chris");
	await calendar.getByRole("button", { name: "New event" }).click();
	await expect(
		page
			.getByRole("dialog")
			.getByRole("combobox", { name: "For", exact: true }),
		"The appointment owner picker should use the staged person",
	).toHaveValue("Chris");
});
test("screen order survives reload and keeps the date draft", async ({
	page,
}) => {
	// Arrange
	await page.goto("/");
	await page.getByText("Display settings", { exact: true }).click();
	await page
		.getByRole("checkbox", { name: "Show Import preview on Overview" })
		.check();
	const input = page.getByLabel("Reference date");
	await input.fill("2028-02-29");
	await page.getByText("Panel order", { exact: true }).click();
	const move = page.getByRole("button", { name: "Calendar first" });
	// Act
	await move.press("Enter", { timeout: 3000 });
	// Assert
	await expect(
		input,
		"Changing panel order should preserve the unfinished date",
	).toHaveValue("2028-02-29");
	await expect(
		page.locator("main > article").first(),
		"Choosing Calendar first should place its panel at the top",
	).toHaveAccessibleName("Calendar");
	await page.reload();
	await expect(
		page.locator("main > article").first(),
		"Calendar should remain the first panel after reload",
	).toHaveAccessibleName("Calendar");
	await page.getByText("Panel order", { exact: true }).click();
	await page.getByRole("button", { name: "Import preview first" }).click();
	await expect(
		page.locator("main > article").first(),
		"Choosing Import preview first should restore its top position",
	).toHaveAccessibleName("Import preview");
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
	await expect(
		page.locator("main"),
		"Light theme should survive reload",
	).toHaveAttribute("data-theme", "light");
	await expect(
		page.getByLabel("Calendar width"),
		"Compact calendar width should survive reload",
	).toHaveValue("compact");
	expect(
		(await calendar.boundingBox())?.width,
		"Compact width should reduce the calendar panel width on a kiosk",
	).toBeLessThan(originalWidth);
	await page.setViewportSize({ width: 375, height: 740 });
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
		"Compact layout should still fit a phone without horizontal scrolling",
	).toBe(true);
	expect(
		(await new AxeBuilder({ page }).analyze()).violations,
		"The compact light layout should pass the automated accessibility scan",
	).toEqual([]);
	const otherScreen = await browser.newContext();
	try {
		const otherPage = await otherScreen.newPage();
		await otherPage.goto(page.url());
		await expect(
			otherPage.getByLabel("Theme", { exact: true }),
			"A separate browser profile should follow the device colour mode",
		).toHaveValue("system");
		await expect(
			otherPage.getByLabel("Calendar width"),
			"A separate browser profile should start with full-width panels",
		).toHaveValue("full");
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
	await expect(
		page.locator("main"),
		"Light theme should apply for the current session with storage blocked",
	).toHaveAttribute("data-theme", "light");
	await expect(
		page.getByText("Display settings apply until reload."),
		"The preview should tell the household that settings are temporary",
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
	await expect(
		page,
		"Choosing Calendar should update the URL for direct links",
	).toHaveURL(/#calendar$/);
	await expect(
		navigation.getByRole("link", { name: "Calendar", exact: true }),
		"The active calendar route should be announced in dashboard navigation",
	).toHaveAttribute("aria-current", "page");
	await expect(
		date,
		"The import date input should be hidden on the Calendar view",
	).toBeHidden();
	await page.goBack();
	await expect(
		date,
		"Browser Back should show the unfinished date again",
	).toHaveValue("2028-02-29");
	await page.goto("/#settings");
	await expect(
		page.getByText("Display settings", { exact: true }),
		"The Settings link should open display controls directly",
	).toBeVisible();
});

test("overview panels can be hidden, restored and reset per screen", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#settings");
	const navigation = page.getByRole("navigation", { name: "Dashboard" });
	const calendar = page.getByRole("article", { name: "Calendar" });
	const showCalendar = page.getByRole("checkbox", {
		name: "Show Calendar on Overview",
	});
	await page.getByText("Display settings", { exact: true }).click();
	// Act
	await showCalendar.uncheck({ timeout: 3000 });
	await page.getByLabel("Calendar width").selectOption("compact");
	await page.getByLabel("Theme", { exact: true }).selectOption("light");
	await page.getByText("Panel order", { exact: true }).click();
	await page.getByRole("button", { name: "Calendar first" }).click();
	await navigation.getByRole("link", { name: "Overview" }).click();
	// Assert
	await expect(
		calendar,
		"A hidden calendar should leave the overview",
	).toBeHidden();
	await navigation.getByRole("link", { name: "Calendar", exact: true }).click();
	await expect(
		calendar,
		"A hidden overview panel should still be reachable from navigation",
	).toBeVisible();
	await navigation.getByRole("link", { name: "Settings" }).click();
	await page.reload();
	await page.getByText("Display settings", { exact: true }).click();
	await expect(
		showCalendar,
		"Overview visibility should survive a page reload",
	).not.toBeChecked();
	await page.getByRole("button", { name: "Reset layout" }).click();
	await expect(
		page.getByLabel("Theme", { exact: true }),
		"Reset layout should preserve the chosen theme",
	).toHaveValue("light");
	await expect(
		showCalendar,
		"Reset should show the calendar on Overview again",
	).toBeChecked();
	await expect(
		page.getByLabel("Calendar width"),
		"Reset should restore the full width",
	).toHaveValue("full");
	await navigation.getByRole("link", { name: "Overview" }).click();
	await expect(
		page.locator("main > article").first(),
		"Reset should restore the original panel order",
	).toHaveAttribute("aria-label", "Import preview");
	await expect(
		page.locator("main > article:visible").first(),
		"Reset should keep the developer import preview off the default Overview",
	).toHaveAccessibleName("Calendar");
	await expect(
		calendar,
		"Reset should restore the calendar on the overview",
	).toBeVisible();
});

test("screen scale and panel spacing persist without horizontal overflow", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 1024, height: 600 });
	await page.goto("/");
	await page.getByText("Display settings", { exact: true }).click();
	const scale = page.getByLabel("Display scale");
	const spacing = page.getByLabel("Panel spacing");
	// Act
	await scale.selectOption("125", { timeout: 3000 });
	await spacing.selectOption("spacious");
	await page.reload();
	// Assert
	await page.getByText("Display settings", { exact: true }).click();
	await expect(scale, "The display scale should survive reload").toHaveValue(
		"125",
	);
	await expect(spacing, "The panel spacing should survive reload").toHaveValue(
		"spacious",
	);
	const presentation = await page.locator("main").evaluate((main) => {
		const panel = main.querySelector("article");
		return {
			scale: getComputedStyle(main).zoom,
			gap: panel && getComputedStyle(panel).marginBottom,
		};
	});
	expect(
		presentation,
		"The saved settings should change the rendered scale and panel gap",
	).toEqual({ scale: "1.25", gap: "48px" });
	await page.setViewportSize({ width: 375, height: 740 });
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
		"The largest supported display scale should fit a narrow window",
	).toBe(true);
	await page.getByRole("button", { name: "Reset layout" }).click();
	await expect(scale, "Reset should restore the default scale").toHaveValue(
		"100",
	);
	await expect(
		spacing,
		"Reset should restore the default panel spacing",
	).toHaveValue("comfortable");
});

test("navigation can be reordered and reset on an individual screen", async ({
	page,
	browser,
}) => {
	// Arrange
	await page.goto("/#settings");
	const navigation = page.getByRole("navigation", { name: "Dashboard" });
	await page.getByText("Navigation order", { exact: true }).click();
	const calendarPosition = page.getByLabel("Calendar position");
	// Act
	await calendarPosition.selectOption("1", { timeout: 3000 });
	await page.reload();
	// Assert
	await expect(
		navigation.getByRole("link").first(),
		"Calendar should stay first after reloading this screen",
	).toHaveText("Calendar");
	await expect(
		navigation.getByRole("link", { name: "Settings" }),
		"Reordering links should preserve the selected page",
	).toHaveAttribute("aria-current", "page");
	const otherScreen = await browser.newContext();
	try {
		const otherPage = await otherScreen.newPage();
		await otherPage.goto(page.url());
		await expect(
			otherPage
				.getByRole("navigation", { name: "Dashboard" })
				.getByRole("link")
				.first(),
			"Another screen should keep the default navigation",
		).toHaveText("Overview");
	} finally {
		await otherScreen.close();
	}
	await page.getByText("Navigation order", { exact: true }).click();
	await page.getByRole("button", { name: "Reset navigation" }).click();
	await expect(
		navigation.getByRole("link").first(),
		"Reset should restore the default navigation",
	).toHaveText("Overview");
});

test("families can add a profile and use it in the calendar without reloading", async ({
	page,
}) => {
	// Arrange
	await page.goto("/");
	const navigation = page.getByRole("navigation", { name: "Dashboard" });
	await navigation
		.getByRole("link", { name: "Profiles", exact: true })
		.click({ timeout: 3000 });
	const name = page.getByLabel("Profile name");
	// Act
	await name.fill("River");
	await page.getByRole("button", { name: "Add profile" }).click();
	// Assert
	await expect(
		page
			.getByRole("region", { name: "Profiles" })
			.getByText("River", { exact: true }),
		"The new profile should appear in the household list",
	).toBeVisible();
	await navigation.getByRole("link", { name: "Calendar", exact: true }).click();
	await expect(
		page.getByLabel("Profile").getByRole("option", { name: "River" }),
		"The calendar should offer the new owner without an app reload",
	).toHaveCount(1);
});

test("families can upload and clear a profile picture from the dashboard", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#profiles");
	await page.getByLabel("Profile name").fill("Casey");
	await page.getByRole("button", { name: "Add profile" }).click();
	const member = page.getByRole("listitem").filter({ hasText: "Casey" });
	const picture = member.locator("img");
	const sample = await page.evaluate(() => {
		const canvas = document.createElement("canvas");
		canvas.width = 300;
		canvas.height = 200;
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Canvas is not available");
		context.fillStyle = "#327668";
		context.fillRect(0, 0, canvas.width, canvas.height);
		return canvas.toDataURL("image/png").split(",")[1] ?? "";
	});

	// Act
	const photoInput = member.getByLabel("Change photo for Casey");
	await photoInput.setInputFiles(
		{
			name: "sample.png",
			mimeType: "image/png",
			buffer: Buffer.from(sample, "base64"),
		},
		{ timeout: 3000 },
	);

	// Assert
	await expect(
		picture,
		"The uploaded square photo should be displayed",
	).toBeVisible();
	await expect
		.poll(
			() =>
				picture.evaluate((image: HTMLImageElement) => [
					image.naturalWidth,
					image.naturalHeight,
				]),
			{ message: "The photo should be cropped to a 160 pixel square" },
		)
		.toEqual([160, 160]);
	await page.reload();
	await expect(
		picture,
		"The uploaded photo should survive reloading Profiles",
	).toBeVisible();
	await member.getByRole("button", { name: "Remove photo for Casey" }).click();
	await expect(
		picture,
		"Removing the picture should clear the avatar",
	).toHaveCount(0);
	await expect(
		member,
		"Removing a photo should preserve the profile itself",
	).toBeVisible();
});

test("families can rename and remove profiles without losing events", async ({
	page,
	request,
}) => {
	// Arrange
	await page.goto("/#profiles");
	await page.getByLabel("Profile name").fill("Robin");
	await page.getByRole("button", { name: "Add profile" }).click();
	const row = page.getByRole("listitem").filter({ hasText: "Robin" });
	await expect(
		row,
		"The profile must be created before assigning an event",
	).toBeVisible();
	const appointment = await request.post("/api/v1/calendar/appointments", {
		data: {
			name: "Preserved event",
			person: "Robin",
			day: "2028-02-29",
			repeat: "None",
		},
	});
	expect(appointment.ok(), "An event should belong to the new profile").toBe(
		true,
	);

	// Act
	await row
		.getByRole("button", { name: "Edit profile for Robin" })
		.click({ timeout: 3000 });
	await row.getByLabel("Name for Robin").fill("Avery");
	await row.getByRole("button", { name: "Save name" }).click();

	// Assert
	const updated = page.getByRole("listitem").filter({ hasText: "Avery" });
	await expect(
		updated,
		"Renaming should update the visible card",
	).toBeVisible();
	await page.reload();
	await expect(updated, "The renamed profile should persist").toBeVisible();
	await updated
		.getByRole("button", { name: "Remove profile for Avery" })
		.click();
	await expect(
		updated.getByText(/move to Family/),
		"Removal should explain what happens to assigned records",
	).toBeVisible();
	await updated.getByRole("button", { name: "Keep profile" }).click();
	await expect(updated, "Cancel should keep the profile").toBeVisible();
	await updated
		.getByRole("button", { name: "Remove profile for Avery" })
		.click();
	await updated
		.getByRole("button", { name: "Move records and remove" })
		.click();
	await expect(
		updated,
		"Confirming removal should clear the profile card",
	).toHaveCount(0);
	const family = await request.get(
		"/api/v1/calendar/agenda?day=2028-02-29&owner=Family",
	);
	expect(
		parseAgenda(await family.json()).find(
			(entry) => entry.name === "Preserved event",
		)?.person,
		"The removed profile's appointment should remain available under Family",
	).toBe("Family");
});

test("the chore schedule lets a family browse a date and recover from an error", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/household/chores/agenda?*", async (route) => {
		const url = new URL(route.request().url());
		await route.fulfill({
			json:
				url.searchParams.get("day") === "2028-02-29"
					? [
							{
								id: "sample-chore",
								name: "Water plants",
								person: "Family",
								points: 3,
								completed: true,
							},
						]
					: [],
		});
	});
	await page.goto("/");
	await page
		.getByRole("navigation", { name: "Dashboard" })
		.getByRole("link", { name: "Chores", exact: true })
		.click({ timeout: 3000 });
	const chores = page.getByRole("region", { name: "Chores" });
	const date = chores.getByLabel("Chore date");
	await expect(
		chores.getByText("Water plants"),
		"A completed staged chore should be visible on its scheduled date",
	).toBeVisible();

	// Act
	await page.route(
		"**/api/v1/household/chores/agenda?*",
		(route) => route.fulfill({ status: 503 }),
		{ times: 1 },
	);
	await date.fill("2028-03-02");

	// Assert
	await expect(
		chores.getByRole("alert"),
		"A failed schedule request should offer a retry",
	).toContainText("Could not load chores");
	await chores.getByRole("button", { name: "Retry" }).click();
	await expect(
		chores.getByText("No chores scheduled for this day."),
		"Retry should replace the error with the returned empty schedule",
	).toBeVisible();
});

test("completing a chore refreshes the selected schedule", async ({ page }) => {
	// Arrange
	let completed = false;
	let submittedDay = "";
	await page.route("**/api/v1/household/chores/agenda?*", (route) =>
		route.fulfill({
			json: [
				{
					id: "dishes",
					name: "Dishes",
					person: "Family",
					points: 5,
					completed,
				},
			],
		}),
	);
	await page.route("**/api/v1/household/chores/dishes/complete", (route) => {
		submittedDay = route.request().postDataJSON().day;
		completed = true;
		return route.fulfill({ status: 204 });
	});
	await page.route("**/api/v1/household/chores/dishes/complete?*", (route) => {
		completed = false;
		return route.fulfill({ status: 204 });
	});
	await page.goto("/#chores");
	const chore = page.getByRole("listitem").filter({ hasText: "Dishes" });

	// Act
	await chore
		.getByRole("button", { name: "Complete Dishes" })
		.click({ timeout: 3000 });

	// Assert
	await expect(
		chore.getByText(/Done/),
		"The schedule should show the completed occurrence after refreshing",
	).toBeVisible();
	expect(
		submittedDay,
		"The completion should use the date shown on the chore schedule",
	).toBe("2028-02-29");
	await expect(
		chore.getByRole("button", { name: "Complete Dishes" }),
		"A completed occurrence should stop offering duplicate completion",
	).toHaveCount(0);
	await chore
		.getByRole("button", { name: "Undo Dishes" })
		.click({ timeout: 3000 });
	await page.getByRole("button", { name: "Confirm undo" }).click();
	await expect(
		chore.getByRole("button", { name: "Complete Dishes" }),
		"Undo should reopen the occurrence for completion",
	).toBeVisible();
});

test("the dashboard can add, edit and remove a chore schedule", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#chores");
	await page
		.getByRole("button", { name: "Manage chores" })
		.click({ timeout: 3000 });
	const library = page.getByRole("region", { name: "Chore library" });

	// Act
	await library.getByRole("button", { name: "Add chore" }).click();
	await library.getByLabel("Chore name").fill("Sweep patio");
	await library.getByLabel("Repeat").selectOption("daily");
	await library.getByRole("button", { name: "Save chore" }).click();

	// Assert
	const initial = library
		.getByRole("listitem")
		.filter({ hasText: "Sweep patio" });
	await expect(
		initial,
		"The saved chore should appear in the library",
	).toBeVisible();
	await initial.getByRole("button", { name: "Edit Sweep patio" }).click();
	await library.getByLabel("Chore name").fill("Sweep porch");
	await library.getByRole("button", { name: "Save chore" }).click();
	const edited = library
		.getByRole("listitem")
		.filter({ hasText: "Sweep porch" });
	await expect(edited, "The renamed chore should be visible").toBeVisible();
	await edited.getByRole("button", { name: "Remove Sweep porch" }).click();
	await library.getByRole("button", { name: "Confirm removal" }).click();
	await expect(
		edited,
		"Removing the schedule should hide that chore",
	).toHaveCount(0);
});

test("rewards can be created, redeemed and refunded from the dashboard", async ({
	page,
	request,
}) => {
	// Arrange
	const chore = await request.post("/api/v1/household/chores", {
		data: {
			name: "Laundry",
			person: "Sam",
			points: 5,
			start: "2028-02-29",
			repeat: "once",
		},
	});
	expect(chore.ok(), "The fixture chore should be created").toBe(true);
	const award = await request.post(`${chore.headers().location}/complete`, {
		data: { day: "2028-02-29" },
	});
	expect(award.ok(), "The chore should grant spendable points").toBe(true);
	await page.goto("/#rewards");
	const board = page.getByRole("region", { name: "Rewards" });
	await board
		.getByRole("group", { name: "Points for" })
		.getByRole("button", { name: /Sam/ })
		.click({ timeout: 3000 });
	await expect(
		board.getByText("5 points", { exact: true }),
		"The selected profile's balance should show earned points",
	).toBeVisible();

	// Act
	await board.getByRole("button", { name: "Add reward" }).click();
	await board.getByLabel("Reward name").fill("Movie");
	await board.getByLabel("Reward cost").fill("4");
	await board.getByRole("button", { name: "Save reward" }).click();
	await board.getByRole("button", { name: "Redeem Movie" }).click();
	await board.getByRole("button", { name: "Confirm redemption" }).click();

	// Assert
	await expect(
		board.getByText("1 point", { exact: true }),
		"Redemption should subtract the offer's price",
	).toBeVisible();
	await board.getByRole("button", { name: "Undo Movie" }).click();
	await board.getByRole("button", { name: "Confirm undo" }).click();
	await expect(
		board.getByText("5 points", { exact: true }),
		"Undo should refund the original reward price",
	).toBeVisible();
});

test("household overview cards show chores and points and can be reordered", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/household/chores/agenda?*", (route) =>
		route.fulfill({
			json: [
				{
					id: "chosen",
					name: "Water plants",
					person: "Family",
					points: 3,
					completed: false,
				},
				{
					id: "finished",
					name: "Clear table",
					person: "Family",
					points: 4,
					completed: true,
				},
			],
		}),
	);
	await page.route("**/api/v1/household/rewards?*", (route) =>
		route.fulfill({ json: { balance: 12, rewards: [], history: [] } }),
	);
	await page.route("**/api/v1/household/groceries", (route) =>
		route.fulfill({
			json: [
				{ name: "Cereal", done: false },
				{ name: "Apples", done: true },
			],
		}),
	);
	await page.goto("/");
	const chores = page.getByRole("article", { name: "Chores today" });
	const points = page.getByRole("article", { name: "Reward points" });

	// Act
	await page.getByText("Panel order", { exact: true }).click();
	await page
		.getByRole("button", { name: "Reward points first" })
		.click({ timeout: 3000 });
	await page.reload();

	// Assert
	await expect(
		page.locator("main > article").first(),
		"The overview card order should survive reload",
	).toHaveAccessibleName("Reward points");
	await expect(
		points.getByText("12 points"),
		"The rewards card should reflect the Family balance",
	).toBeVisible();
	await expect(
		chores.getByText("1 of 2 done"),
		"The chore card should show today's completion count",
	).toBeVisible();
	await expect(
		chores.getByText("Water plants"),
		"The next open chore should be visible",
	).toBeVisible();
	await expect(
		page
			.getByRole("article", { name: "Groceries left" })
			.getByText("1 left to buy"),
		"The overview should count only unchecked groceries",
	).toBeVisible();
});

test("groceries support bulk paste, rename, hide, clear, undo and redo", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#groceries");
	const list = page.getByRole("region", { name: "Groceries" });
	const milk = list.getByRole("listitem").filter({ hasText: "Milk" });

	// Act
	await list.getByText("Paste items", { exact: true }).click({ timeout: 3000 });
	await list.getByLabel("One item per line").fill("- Milk\n• Apples\nmilk");
	await list.getByRole("button", { name: "Add pasted items" }).click();

	// Assert
	await expect(
		milk,
		"Bulk paste should remove bullets and merge duplicate names",
	).toHaveCount(1);
	await list.getByLabel("Purchased Milk").check();
	await expect(
		list.getByLabel("Purchased Milk"),
		"Checking an item should persist its purchased state",
	).toBeChecked();
	await list.getByRole("button", { name: "Hide checked" }).click();
	await expect(
		milk,
		"Hide checked should filter purchased items from view",
	).toHaveCount(0);
	await list.getByRole("button", { name: "Edit Apples" }).click();
	await list.getByLabel("New item name").fill("Pears");
	await list.getByRole("button", { name: "Save item" }).click();
	await expect(
		list.getByText("Pears", { exact: true }),
		"Renaming should update the item in place",
	).toBeVisible();
	await list.getByRole("button", { name: "Clear checked" }).click();
	await list.getByRole("button", { name: "Undo" }).click();
	await list.getByRole("button", { name: "Show checked" }).click();
	await expect(
		list.getByLabel("Purchased Milk"),
		"Undo should restore the cleared purchased item",
	).toBeChecked();
	await list.getByRole("button", { name: "Redo" }).click();
	await expect(milk, "Redo should finish saving before the reload").toHaveCount(
		0,
	);
	await page.reload();
	await expect(
		list.getByText("Pears", { exact: true }),
		"Clearing checked items must preserve unchecked groceries",
	).toBeVisible();
	await expect(
		milk,
		"Redo should persist the removal after a reload",
	).toHaveCount(0);
});

test("a stale grocery screen keeps its draft and reloads newer groceries", async ({
	page,
	request,
}) => {
	// Arrange
	await page.goto("/#groceries");
	const list = page.getByRole("region", { name: "Groceries" });
	const item = list.getByLabel("Grocery item");
	await expect(
		item,
		"The grocery screen should load before creating a competing edit",
	).toBeEnabled();
	const saved = await request.get("/api/v1/household/groceries");
	const groceries = await saved.json();
	const other = await request.put("/api/v1/household/groceries", {
		headers: { "If-Match": saved.headers().etag ?? "" },
		data: [...groceries, { name: "Added elsewhere", done: false }],
	});
	expect(
		other.status(),
		"The competing screen should save against the latest revision",
	).toBe(204);

	// Act
	await item.fill("My unsaved draft");
	await list.getByRole("button", { name: "Add item" }).click();

	// Assert
	await expect(
		list.getByRole("alert"),
		"The stale write should explain that another screen changed the list",
	).toContainText("another screen");
	await expect(
		list.getByText("Added elsewhere"),
		"The stale screen should reload the persisted list",
	).toBeVisible();
	await expect(
		item,
		"The unsaved item should remain available to resubmit",
	).toHaveValue("My unsaved draft");
});

const ricePhoto = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64",
);

test("recipes, favorites, portions and shopping review stay together", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#meals");
	const meals = page.getByRole("region", { name: "Meals" });
	await meals.getByRole("button", { name: "Add a recipe" }).click();
	await meals.getByLabel("Recipe name").fill("Rice");
	await meals
		.getByRole("textbox", { name: "Ingredients", exact: true })
		.fill("2 cups rice\n½ cup beans\n1 1/2 cups stock\nsalt");
	await meals.getByLabel("Instructions").fill("Simmer");
	await meals.getByLabel("Photo").setInputFiles({
		name: "rice.png",
		mimeType: "image/png",
		buffer: ricePhoto,
	});
	await expect(
		meals.getByRole("img", { name: "Recipe preview" }),
		"The selected photo should be previewed before it is saved",
	).toBeVisible();

	// Act
	await meals.getByRole("button", { name: "Save recipe" }).click();
	await meals.getByRole("button", { name: "Favorite Rice" }).click();
	await meals.getByRole("button", { name: /Favorites/ }).click();
	await meals.getByRole("button", { name: /Feb 29/ }).click();
	await meals.getByRole("button", { name: "Suggest dinner" }).click();

	// Assert
	await expect(
		meals.getByLabel("Dinner", { exact: true }),
		"Suggest dinner should choose the favorite that is not already planned",
	).toHaveValue("Rice");
	await meals.getByLabel("Planned servings").fill("6");
	await expect(
		meals.getByText("0.75 cup beans"),
		"Changing the serving count should preview the scaled ingredients",
	).toBeVisible();
	await meals.getByLabel("Add ingredients to groceries").check();
	await meals.getByRole("button", { name: "Save dinner" }).click();
	await expect(
		meals.getByRole("button", { name: /Feb 29/ }),
		"Saving dinner should show the planned serving count before leaving the page",
	).toContainText("serves 6");
	await page.reload();
	await expect(
		meals.locator("img"),
		"The recipe photo should still be there after reload",
	).toBeVisible();
	await page.goto("/#groceries");
	const list = page.getByRole("region", { name: "Groceries" });
	await expect(
		list.getByText("3 cups rice", { exact: true }),
		"Saving dinner should add the scaled rice",
	).toBeVisible();
	await expect(
		list.getByText("0.75 cup beans", { exact: true }),
		"The bean quantity should use the larger serving count",
	).toBeVisible();
	await expect(
		list.getByText("2.25 cups stock", { exact: true }),
		"Mixed numbers should scale with the serving count",
	).toBeVisible();
	await expect(
		list.getByText("salt", { exact: true }),
		"Seasonings without a quantity should be copied as written",
	).toBeVisible();
	await page.goto("/#meals");
	await meals.getByRole("button", { name: "Review shopping list" }).click();
	const review = page.getByRole("region", { name: "Shopping review" });
	await expect(
		review.locator("input:disabled"),
		"Ingredients already on the open list should not be selected again",
	).toHaveCount(4);
	await review.getByRole("button", { name: "Close review" }).click();
	await meals.getByRole("button", { name: "Edit Rice" }).click();
	await expect(
		meals.getByLabel("Original servings"),
		"Editing should keep the recipe's original serving count",
	).toHaveValue("4");
	await meals.getByRole("button", { name: "Remove photo" }).click();
	await meals.getByRole("button", { name: "Save recipe" }).click();
	await expect(
		meals.locator("img"),
		"Removing the photo should clear it from the cookbook",
	).toHaveCount(0);
});

test("a new serving count cancels the previous dinner preview", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/household/cookbook", (route) =>
		route.fulfill({
			headers: { etag: '"fixture"' },
			json: {
				recipes: [
					{
						name: "Beans",
						serves: 4,
						ingredients: "½ cup beans",
						method: "",
						photo: null,
						favorite: false,
					},
				],
				meals: [{ day: "2028-02-29", name: "Beans", portions: 4 }],
			},
		}),
	);
	const initialScale = (request: {
		postDataJSON(): { portions?: number };
		url(): string;
	}) =>
		request.url().endsWith("/household/cookbook/scale") &&
		request.postDataJSON().portions === 4;
	await page.route("**/api/v1/household/cookbook/scale", (route) => {
		// Hold the first preview so that the next edit supersedes it in flight.
		if (!initialScale(route.request())) return route.continue();
	});
	await page.goto("/#meals");
	const meals = page.getByRole("region", { name: "Meals" });
	await Promise.all([
		page.waitForRequest(initialScale),
		meals.getByRole("button", { name: /Feb 29/ }).click(),
	]);

	// Act
	const [cancelled] = await Promise.all([
		page.waitForEvent("requestfailed", {
			predicate: initialScale,
			timeout: 3000,
		}),
		meals.getByLabel("Planned servings").fill("6"),
	]);

	// Assert
	expect(
		cancelled.failure()?.errorText,
		"Editing servings cancels the older scale request",
	).toContain("ERR_ABORTED");
	await expect(
		meals.getByText("0.75 cup beans"),
		"The preview reflects the newest serving count",
	).toBeVisible();
});

test("a stale recipe editor keeps the unsaved draft", async ({
	page,
	request,
}) => {
	// Arrange
	await page.goto("/#meals");
	const meals = page.getByRole("region", { name: "Meals" });
	await meals.getByRole("button", { name: "Add a recipe" }).click();
	await expect(
		meals.getByRole("textbox", { name: "Recipe name" }),
		"The editor should be ready before another screen changes the cookbook",
	).toBeEnabled();
	const saved = await request.get("/api/v1/household/cookbook");
	const other = await request.put("/api/v1/household/cookbook", {
		headers: { "if-match": saved.headers().etag ?? "" },
		data: {
			recipes: [
				{
					name: "Soup",
					serves: 4,
					ingredients: "water",
					method: "Boil",
					photo: null,
					favorite: false,
				},
			],
			meals: [],
		},
	});
	expect(
		other.status(),
		"The other screen should save with the current cookbook version",
	).toBe(204);

	// Act
	await meals.getByRole("textbox", { name: "Recipe name" }).fill("Stew");
	await meals.getByRole("textbox", { name: "Ingredients" }).fill("beans");
	await meals.getByRole("textbox", { name: "Instructions" }).fill("Simmer");
	await meals.getByRole("button", { name: "Save recipe" }).click();

	// Assert
	await expect(
		meals.getByRole("alert"),
		"The open editor should explain that another window changed the cookbook",
	).toContainText("another window");
	await expect(
		meals.getByRole("textbox", { name: "Recipe name" }),
		"The unsaved recipe name should stay in the editor",
	).toHaveValue("Stew");
	await expect(
		meals.getByRole("heading", { name: "Soup", level: 3 }),
		"The editor should show the recipe saved by the other window",
	).toBeVisible();
});

test("tonight's dinner card opens the meal plan", async ({ page, request }) => {
	// Arrange
	const saved = await request.get("/api/v1/household/cookbook");
	const planned = await request.put("/api/v1/household/cookbook", {
		headers: { "if-match": saved.headers().etag ?? "" },
		data: {
			recipes: [
				{
					name: "Rice",
					serves: 4,
					ingredients: "rice",
					method: "Simmer",
					photo: null,
					favorite: true,
				},
			],
			meals: [{ day: "2028-02-29", name: "Rice", portions: 6 }],
		},
	});
	expect(
		planned.status(),
		"The dinner card should have a saved meal to show",
	).toBe(204);

	// Act
	await page.goto("/");
	const card = page.getByRole("article", { name: "Tonight's dinner" });

	// Assert
	await expect(
		card.getByText("Rice", { exact: true }),
		"The overview should name tonight's planned dinner",
	).toBeVisible();
	await expect(
		card.getByText("Serves 6"),
		"The overview should show the planned serving count",
	).toBeVisible();
	await card.getByRole("link", { name: "Open meals" }).click();
	await expect(
		page.getByRole("heading", { name: "Meals" }),
		"The dinner card should open the meal plan",
	).toBeVisible();
});

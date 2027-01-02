import { expect, test } from "./fixtures";

test("calendar search narrows the selected period and clears without losing the person", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 360, height: 800 });
	await page.goto("/#calendar");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	const search = calendar.getByRole("searchbox", { name: "Search events" });
	const holiday = calendar.getByText("Holiday", { exact: true });
	const lesson = calendar.getByText("Lesson", { exact: true });
	await expect(holiday, "The shared event is loaded").toBeVisible();
	await expect(lesson, "The lesson is in the same week").toBeVisible();

	// Act
	await search.fill("  HOLid  ");
	await calendar.getByLabel("Event type").selectOption("all-day");

	// Assert
	await expect(
		holiday,
		"Partial titles match without regard to case or whitespace",
	).toBeVisible();
	await expect(lesson, "Unrelated titles disappear").toHaveCount(0);
	await calendar.getByLabel("Event type").selectOption("timed");
	await expect(
		calendar.getByText("No matching events in this period."),
		"Distinguish filtered results from an empty calendar",
	).toBeVisible();
	await calendar.getByLabel("Profile").selectOption("Alex");
	await calendar.getByRole("button", { name: "Clear filters" }).click();
	await expect(
		holiday,
		"Clearing search and type restores shared events",
	).toBeVisible();
	await expect(lesson, "The person filter remains active").toHaveCount(0);
	await expect(
		search,
		"A keyboard user can start another search",
	).toBeFocused();
	await expect(
		calendar.getByLabel("Event type"),
		"All event types are visible again",
	).toHaveValue("all");
	expect(
		await calendar.evaluate(
			(element) => element.scrollWidth <= element.clientWidth,
		),
		"The search controls fit a phone",
	).toBe(true);
});

test("calendar search follows the active day, week and month without saving the query", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#calendar");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	const search = calendar.getByRole("searchbox", { name: "Search events" });
	const type = calendar.getByLabel("Event type");
	const lesson = calendar.getByText("Lesson", { exact: true });
	await expect(lesson, "The selected date has a timed event").toBeVisible();

	// Act
	await search.fill("LESS");
	await type.selectOption("timed");
	await calendar.getByRole("button", { name: "Day", exact: true }).click();

	// Assert
	await expect(lesson, "Day view shows matching titles").toBeVisible();
	await calendar.getByRole("button", { name: "Next period" }).click();
	await expect(
		calendar.getByText("No matching events in this period."),
		"Moving forward reapplies both filters",
	).toBeVisible();
	await calendar.getByRole("button", { name: "Week", exact: true }).click();
	await expect(lesson, "The week includes the earlier day again").toBeVisible();
	await calendar.getByRole("button", { name: "Month", exact: true }).click();
	await expect(
		lesson,
		"The same title is in the six-week month grid",
	).toBeVisible();
	await expect(
		calendar.getByText("Holiday", { exact: true }),
		"Other events stay hidden",
	).toHaveCount(0);
	await expect(
		calendar.getByText("1 matching event in this period."),
		"The visible count is announced",
	).toBeVisible();
	await page.reload();
	await expect(
		search,
		"A shared display forgets the previous search after reload",
	).toHaveValue("");
	await expect(type, "A new session starts with all event types").toHaveValue(
		"all",
	);
});

test("calendar combines individual feeds and categories even when two linked calendars share an owner", async ({
	page,
}) => {
	// Arrange
	const first = "10000000-0000-4000-8000-000000000001";
	const second = "10000000-0000-4000-8000-000000000002";
	await page.route("**/api/v1/calendar/feeds", (route) =>
		route.fulfill({
			json: [first, second].map((id) => ({
				id,
				provider: "Google",
				owner: "Family",
				stale: false,
			})),
		}),
	);
	const event = {
		person: "Family",
		time: null,
		occurrence: "2028-02-29",
		readOnly: true,
	};
	await page.route("**/api/v1/calendar/agenda?*", (route) =>
		route.fulfill({
			json: [
				{
					...event,
					id: "a",
					name: "Rehearsal",
					calendarId: first,
					categories: ["Music", "School"],
				},
				{
					...event,
					id: "b",
					name: "Recital",
					calendarId: second,
					categories: ["Music"],
				},
				{
					...event,
					id: "c",
					name: "Study",
					calendarId: first,
					categories: ["School"],
				},
				{ ...event, id: "d", name: "Errands", readOnly: false, categories: [] },
			],
		}),
	);
	await page.goto("/#calendar");
	const view = page.getByRole("region", { name: "Family calendar" });
	const source = view.getByRole("combobox", { name: "Calendar source" });
	const category = view.getByRole("combobox", {
		name: "Category",
		exact: true,
	});

	// Act
	await expect(source, "Each linked feed has a distinct choice").toBeVisible({
		timeout: 3000,
	});
	await view.getByText("Calendar subscriptions", { exact: true }).click();
	await expect(
		view.getByRole("button", { name: /Remove Google for .* · 2$/ }),
		"Duplicate names match the numbered source picker",
	).toHaveCount(1);
	await source.selectOption(first);
	await category.selectOption({ label: "Music" });

	// Assert
	await expect(
		view.locator(".entry"),
		"Only the matching event from this feed remains",
	).toHaveCount(1);
	await expect(
		view.getByText("Rehearsal", { exact: true }),
		"Secondary imported categories are searchable",
	).toBeVisible();
	await source.selectOption(second);
	await expect(
		view.getByText("Recital", { exact: true }),
		"The second source can be selected independently",
	).toBeVisible();
	await source.selectOption("local");
	await expect(source, "Local filtering stays selected").toHaveValue("local");
	await category.selectOption({ label: "Uncategorized" });
	await expect(
		view.getByText("Errands", { exact: true }),
		"Older local events without categories remain visible",
	).toBeVisible();
	await view.getByRole("button", { name: "Clear filters" }).click();
	await expect(
		view.locator(".entry"),
		"Reset includes every source",
	).toHaveCount(4);
});

test("calendar category survives an event save and page reload", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#calendar");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	await calendar
		.getByRole("button", { name: "New event", exact: true })
		.click();
	const dialog = page.getByRole("dialog");
	const title = "Sample club planning";
	await dialog.getByLabel("Event name").fill(title);

	// Act
	await dialog.getByLabel("Category", { exact: true }).fill("School");
	await dialog.getByRole("button", { name: "Save", exact: true }).click();
	await expect(dialog, "Saving closes the form").toBeHidden();
	await page.reload();
	await calendar
		.getByLabel("Category", { exact: true })
		.selectOption({ label: "School" });

	// Assert
	await calendar.getByText(title, { exact: true }).click();
	await expect(
		dialog.getByLabel("Category", { exact: true }),
		"Reopening retains the category",
	).toHaveValue("School");
});

test("Google sharing links stay on the display and a corrected iCal link can connect", async ({
	page,
}) => {
	// Arrange
	const submitted: string[] = [];
	await page.setViewportSize({ width: 375, height: 810 });
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({ json: { profile: "Local", calendar: true, owners: [] } }),
	);
	await page.route("**/api/v1/calendar/feeds", async (route) => {
		const request = route.request();
		if (request.method() === "GET") return route.fulfill({ json: [] });
		submitted.push(request.postDataJSON().url);
		return route.fulfill({ status: 201, json: {} });
	});
	await page.goto("/#calendar");
	const calendar = page.getByRole("region", { name: "Family calendar" });
	await calendar.getByText("Calendar subscriptions", { exact: true }).click();
	const link = calendar.getByLabel("Private calendar link", { exact: true });
	const button = calendar.getByRole("button", {
		name: "Link calendar",
		exact: true,
	});

	// Act
	await link.fill(
		"https://calendar.google.com/calendar/u/0?cid=synthetic-invite",
	);
	await button.click();

	// Assert
	await expect(
		calendar.getByRole("alert").filter({ hasText: "sharing link" }),
		"Explain why the invitation fails",
	).toBeVisible();
	expect(submitted, "A sharing link never reaches the API").toHaveLength(0);
	await expect(link, "Focus returns to the private field").toBeFocused();
	await expect(
		calendar.getByText(/Copy the Secret address/),
		"The form shows where to get the subscription",
	).toBeVisible();
	const example =
		"https://calendar.google.com/calendar/ical/demo/private-example/basic.ics";
	await link.fill(example);
	await button.click();
	await expect(link, "A successful link clears the private field").toHaveValue(
		"",
	);
	expect(submitted, "Only the subscription is submitted").toEqual([example]);
	await expect(
		calendar.getByText("Calendar connected", { exact: false }),
		"Success is announced",
	).toBeVisible();
});

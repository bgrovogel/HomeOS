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

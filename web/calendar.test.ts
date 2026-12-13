import { expect, test } from "vitest";
import { move, visibleDays } from "./src/features/calendar/calendar";

test.each([
	["day", "2027-03-14", 1, "2027-03-15"],
	["day", "2027-11-08", -1, "2027-11-07"],
	["week", "2027-03-07", 1, "2027-03-14"],
	["week", "2028-01-03", -1, "2027-12-27"],
	["month", "2028-01-31", 1, "2028-02-29"],
	["month", "2027-03-31", -1, "2027-02-28"],
	["month", "2027-12-15", 1, "2028-01-15"],
] as const)("moves %s from %s by %i", (mode, day, step, expected) => {
	// Arrange
	const selection = { mode, day };
	// Act
	const actual = move(selection, step);
	// Assert
	expect(actual).toBe(expected);
});
test.each([
	["day", false, "2028-02-29", "2028-02-29", 1],
	["week", false, "2028-02-27", "2028-03-04", 7],
	["week", true, "2028-02-28", "2028-03-05", 7],
	["month", false, "2028-01-30", "2028-03-11", 42],
	["month", true, "2028-01-31", "2028-03-12", 42],
] as const)(
	"lays out %s with Monday=%s",
	(mode, monday, start, end, length) => {
		// Arrange
		const selection = { day: "2028-02-29", mode };
		// Act
		const days = visibleDays(selection, monday);
		// Assert
		expect(days).toHaveLength(length);
		expect(days[0]).toBe(start);
		expect(days.at(-1)).toBe(end);
		expect(new Set(days).size).toBe(length);
	},
);

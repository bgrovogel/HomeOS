import { expect, test } from "vitest";
import {
	formatDay,
	parseAgenda,
	parseDraft,
	parseRange,
} from "./src/features/calendar/contract";

test("preserves the calendar day across time zones", () => {
	// Arrange
	const input = { start: "2028-02-29", end: "2028-03-01" };
	// Act
	const result = formatDay(parseRange(input).start);
	// Assert
	expect(result).toBe("Feb 29, 2028");
}, 15_000);
test.each([
	{},
	{ start: "2027-02-29", end: "2027-03-01" },
	{ start: "2027-04-01", end: "2027-03-01" },
])("rejects invalid ranges %o", (value) => {
	// Arrange
	const input = value;
	// Act
	const act = () => parseRange(input);
	// Assert
	expect(act).toThrow();
});

const appointment = {
	id: "practice",
	name: "Practice",
	person: "Alex",
	time: "16:30:00",
	occurrence: "2028-02-29",
	readOnly: false,
};
test.each([null, "00:00:00", "16:30:00"])(
	"accepts a valid agenda time %s",
	(time) => {
		// Arrange
		const input = [{ ...appointment, time }];
		// Act
		const output = parseAgenda(input);
		// Assert
		expect(output).toEqual(input);
	},
);
test.each([
	{ time: "24:00:00" },
	{ occurrence: "2027-02-29" },
	{ readOnly: "false" },
	{ id: "" },
	{ extra: true },
])("rejects invalid appointment %o", (change) => {
	// Arrange
	const input = [{ ...appointment, ...change }];
	// Act
	const act = () => parseAgenda(input);
	// Assert
	expect(act).toThrow();
});

test("checks editable appointments before populating the editor", () => {
	// Arrange
	const draft = {
		name: "Reading",
		person: "Sam",
		day: "2028-02-29",
		time: null,
		end: null,
		repeat: "Weekly",
		until: null,
		notes: null,
		location: null,
	};
	// Act
	const result = parseDraft(draft);
	// Assert
	expect(result).toEqual(draft);
});

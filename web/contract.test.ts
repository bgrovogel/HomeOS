import { expect, test } from "vitest";
import { formatDay, parseRange } from "./contract";

test("preserves the calendar day across time zones", () => {
	// Arrange
	const input = { start: "2028-02-29", end: "2028-03-01" };
	// Act
	const result = formatDay(parseRange(input).start);
	// Assert
	expect(result).toBe("Feb 29, 2028");
});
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

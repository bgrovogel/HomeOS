import { expect, test } from "vitest";
import { formatDay, range } from "./contract";

test("preserves the calendar day across time zones", () => {
	const data = range.parse({ start: "2028-02-29", end: "2028-03-01" });
	expect(formatDay(data.start)).toBe("Feb 29, 2028");
});
test.each([
	{},
	{ start: "2027-02-29", end: "2027-03-01" },
	{ start: "2027-04-01", end: "2027-03-01" },
])("rejects invalid ranges %o", (value) => {
	expect(range.safeParse(value).success).toBe(false);
});

import { expect, test } from "vitest";
import {
	addGroceries,
	pastedNames,
} from "./src/features/groceries/grocery-model";

test("bulk paste trims bullets and blank lines without removing a hyphen inside a name", () => {
	// Arrange
	const input = "  - Green beans\r\n\r\n• Sweet corn\n* Low-salt broth ";
	// Act
	const names = pastedNames(input);
	// Assert
	expect(names, "Each nonblank line should become one grocery name").toEqual([
		"Green beans",
		"Sweet corn",
		"Low-salt broth",
	]);
});

test("adding a purchased item reopens it without changing the original snapshot", () => {
	// Arrange
	const before = [
		{ name: "Milk", done: true },
		{ name: "Bread", done: false },
	];
	// Act
	const after = addGroceries(before, ["milk", "  Eggs ", "EGGS", " "]);
	// Assert
	expect(
		after,
		"Case-insensitive duplicates should reopen or reuse one item",
	).toEqual([
		{ name: "Milk", done: false },
		{ name: "Bread", done: false },
		{ name: "Eggs", done: false },
	]);
	expect(
		before[0]?.done,
		"The original snapshot must remain safe for Undo",
	).toBe(true);
});

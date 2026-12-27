import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ICON_NAMES, iconHref } from "./src/shared/ui/icon-catalog";
import { initialsFor, personSlot } from "./src/shared/ui/person";

describe("shared person avatar slots", () => {
	it.each([1, 2, 3, 4, 5, 6, 7, 8] as const)(
		"accepts person slot %s",
		(slot) => {
			// Arrange
			const requested = slot;
			// Act
			const resolved = personSlot(requested);
			// Assert
			expect(
				resolved,
				`Slot ${requested} should stay in the 1 to 8 range`,
			).toBe(requested);
		},
	);

	it("maps an out-of-range slot onto the first person colour", () => {
		// Arrange
		const requested = 0;
		// Act
		const resolved = personSlot(requested);
		// Assert
		expect(resolved, "An unknown slot should fall back to person 1").toBe(1);
	});

	it("builds initials without using a hard-coded person name", () => {
		// Arrange
		const label = "Riley";
		// Act
		const initials = initialsFor(label);
		// Assert
		expect(initials, "The avatar should use the supplied label").toBe("R");
		expect(
			readFileSync("src/shared/ui/avatar.css", "utf8"),
			"Avatar CSS should colour slots with person tokens",
		).toContain("--hos-person-1");
		expect(
			readFileSync("src/shared/ui/avatar.ts", "utf8"),
			"Avatar source should not hard-code household names",
		).not.toMatch(/\b(Alex|Sam|Riley|Casey)\b/);
	});
});

describe("vendored icon helper", () => {
	it("resolves a vendored Lucide icon that ships as a static asset", () => {
		// Arrange
		const name = "house";
		// Act
		const href = iconHref(name);
		// Assert
		expect(href, "Icons should load from the vendored static folder").toBe(
			"/icons/house.svg",
		);
		expect(
			existsSync("src/core/theme/icons/house.svg"),
			"The house icon should remain a vendored SVG",
		).toBe(true);
	});

	it("includes the shell and home-control icons", () => {
		// Arrange
		const required = [
			"calendar-check",
			"calendar",
			"star",
			"gift",
			"cooking-pot",
			"shopping-basket",
			"cpu",
			"cctv",
			"box",
			"settings",
			"ellipsis",
			"plus",
			"thermometer",
			"music",
			"shield",
			"mic",
		];
		// Act
		const missing = required.filter(
			(name) =>
				!ICON_NAMES.includes(name as (typeof ICON_NAMES)[number]) ||
				!existsSync(`src/core/theme/icons/${name}.svg`),
		);
		// Assert
		expect(missing, "The shell should only use vendored Lucide icons").toEqual(
			[],
		);
	});
});

describe("shared primitive contracts", () => {
	it("gives Button a primary, secondary, ghost and danger hierarchy", () => {
		// Arrange
		const source = readFileSync("src/shared/ui/button.ts", "utf8");
		const css = readFileSync("src/shared/ui/button.css", "utf8");
		// Act
		const variants = ["primary", "secondary", "ghost", "danger"].every(
			(variant) =>
				source.includes(`"${variant}"`) || source.includes(`'${variant}'`),
		);
		// Assert
		expect(variants, "Button should expose the four visual variants").toBe(
			true,
		);
		expect(
			css,
			"Primary and secondary actions should use distinct token fills",
		).toContain("--hos-accent");
		expect(css, "Secondary actions should use a raised surface").toContain(
			"--hos-surface-raised",
		);
		expect(css, "Focus rings should use the shared focus token").toContain(
			"--hos-focus",
		);
		expect(css, "Buttons should keep a 44 px minimum touch target").toMatch(
			/min-height:\s*(?:44px|var\(--hos-touch-dense\))/,
		);
	});

	it("keeps Field, Switch and Dialog accessible contracts in source", () => {
		// Arrange
		const field = readFileSync("src/shared/ui/field.ts", "utf8");
		const toggle = readFileSync("src/shared/ui/switch.html", "utf8");
		const dialog = readFileSync("src/shared/ui/dialog.ts", "utf8");
		// Act
		const fieldCss = readFileSync("src/shared/ui/field.css", "utf8");
		// Assert
		expect(field, "Field should expose a visible label").toContain("label");
		expect(toggle, "Switch should expose the switch role").toContain(
			'role="switch"',
		);
		expect(dialog, "Dialog should close on Escape").toMatch(/Escape|escape/);
		expect(
			fieldCss,
			"Field controls should keep a 44 px minimum height",
		).toMatch(/min-height:\s*(?:44px|var\(--hos-touch-dense\))/);
		expect(
			fieldCss,
			"Field placeholders should use the muted text token",
		).toMatch(/::placeholder[\s\S]*--hos-text-muted/);
	});
});

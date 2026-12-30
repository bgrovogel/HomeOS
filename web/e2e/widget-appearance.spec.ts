import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

test("appearance preview matches one widget and preserves layout on reset", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#settings");
	await page.getByText("Display settings", { exact: true }).click();
	await page
		.getByLabel("Calendar width", { exact: true })
		.selectOption("compact");
	await page.getByText("Widget appearance", { exact: true }).click();
	const widget = page.getByLabel("Choose widget", { exact: true });
	await widget.selectOption({ label: "Calendar" });
	const preview = page.getByRole("region", { name: "Widget preview" });
	const defaults = await preview.evaluate((node) => {
		const css = getComputedStyle(node);
		return { padding: css.paddingLeft, background: css.backgroundColor };
	});

	// Act
	await page.getByLabel("Shape", { exact: true }).selectOption("stripe");
	await page.getByLabel("Corners", { exact: true }).selectOption("square");
	await page.getByLabel("Inner spacing", { exact: true }).selectOption("roomy");
	await page.getByLabel("Typeface", { exact: true }).selectOption("serif");
	await page.getByLabel("Color", { exact: true }).selectOption("mint");
	await page.getByLabel("Density", { exact: true }).selectOption("dense");

	// Assert
	await expect(preview, "Roomy spacing updates the sample").not.toHaveCSS(
		"padding-left",
		defaults.padding,
	);
	const styled = await preview.evaluate((node) => {
		const css = getComputedStyle(node);
		return { padding: css.paddingLeft, background: css.backgroundColor };
	});
	expect(styled.background, "Mint is a visible change").not.toBe(
		defaults.background,
	);
	expect(styled.padding, "Roomy spacing increases the inset").not.toBe(
		defaults.padding,
	);
	await page.goto("/#overview");
	await page.reload();
	const calendar = page.getByRole("article", { name: "Calendar", exact: true });
	await expect(calendar, "The saved color matches the preview").toHaveCSS(
		"background-color",
		styled.background,
	);
	await expect(calendar, "Roomy padding survives reload").toHaveCSS(
		"padding-left",
		styled.padding,
	);
	await expect(calendar, "Square corners apply on Overview").toHaveCSS(
		"border-radius",
		"0px",
	);
	await expect(calendar, "Stripe adds a leading edge").toHaveCSS(
		"border-left-width",
		"6px",
	);
	await expect(
		calendar.locator("h2").first(),
		"The chosen font reaches the calendar heading",
	).toHaveCSS("font-family", /Georgia/);
	await expect(
		calendar,
		"Dense content keeps the custom outer padding",
	).toHaveCSS("--hos-space-3", "8px");
	await expect(
		page.getByRole("article", { name: "Chores today" }),
		"Other panels retain their surface",
	).toHaveCSS("background-color", defaults.background);
	await page.goto("/#calendar");
	await expect(calendar, "A full page keeps its own background").toHaveCSS(
		"background-color",
		defaults.background,
	);
	await page.goto("/#overview");
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByText("Widget appearance", { exact: true }).click();
	await widget.selectOption({ label: "Calendar" });
	await page.getByRole("button", { name: "Reset widget style" }).click();
	await expect(
		calendar,
		"Reset restores just this widget's appearance",
	).toHaveCSS("background-color", defaults.background);
	await expect(
		page.getByLabel("Calendar width", { exact: true }),
		"Resetting the style leaves the layout alone",
	).toHaveValue("compact");
});

test("appearance controls fit a narrow scaled display and recover from corrupt storage", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 320, height: 800 });
	await page.addInitScript(() =>
		localStorage.setItem("homeos.preview.style.Calendar.v1", "{bad"),
	);
	await page.goto("/#overview");
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByLabel("Display scale", { exact: true }).selectOption("125");
	await page.getByText("Widget appearance", { exact: true }).click();
	await page
		.getByLabel("Choose widget", { exact: true })
		.selectOption({ label: "Calendar" });

	// Act
	await page.getByLabel("Color", { exact: true }).selectOption("violet");
	await page.getByLabel("Typeface", { exact: true }).selectOption("system");
	await page.getByLabel("Contrast", { exact: true }).selectOption("more");

	// Assert
	await expect(
		page.getByLabel("Corners", { exact: true }),
		"Malformed preferences restore the default corners",
	).toHaveValue("rounded");
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
		"The editor fits at 125% scale",
	).toBe(true);
	const inset = page.getByLabel("Inner spacing", { exact: true });
	const density = page.getByLabel("Density", { exact: true });
	const preview = page.getByRole("region", { name: "Widget preview" });
	await inset.selectOption("tight");
	await expect(preview, "Narrow spacing starts at half a rem").toHaveCSS(
		"padding-left",
		"8px",
	);
	await density.selectOption("open");
	await expect(preview, "Relaxing density widens the gap").toHaveCSS(
		"row-gap",
		"16px",
	);
	await expect(preview, "Relaxing density preserves narrow margins").toHaveCSS(
		"padding-left",
		"8px",
	);
	const scan = await new AxeBuilder({ page })
		.include("homeos-panel-appearance")
		.analyze();
	expect(
		scan.violations,
		"The expanded editor has accessible controls",
	).toEqual([]);
	await page.getByRole("button", { name: "Reset layout" }).click();
	await expect(
		page.getByLabel("Color", { exact: true }),
		"Layout reset restores default colors",
	).toHaveValue("surface");
});

test("switching between hidden and visible widgets retains separate preferences in temporary mode", async ({
	page,
}) => {
	// Arrange
	await page.emulateMedia({ colorScheme: "dark" });
	await page.addInitScript(() => {
		Object.defineProperty(Storage.prototype, "setItem", {
			value() {
				throw new DOMException("Storage full", "QuotaExceededError");
			},
		});
	});
	await page.goto("/#overview");
	await page.getByText("Display settings", { exact: true }).click();
	await page.getByText("Widget appearance", { exact: true }).click();
	const picker = page.getByLabel("Choose widget", { exact: true });
	const color = page.getByLabel("Color", { exact: true });
	const preview = page.getByRole("region", { name: "Widget preview" });

	// Act
	await picker.selectOption({ label: "Import preview" });
	await color.selectOption("sky");
	await expect(preview, "The preview identifies a hidden panel").toContainText(
		"Hidden on Overview",
	);
	await picker.selectOption({ label: "Calendar" });
	await expect(
		preview,
		"The preview follows the widget selection",
	).toContainText("Calendar");
	await expect(
		preview,
		"The preview uses Calendar's default surface",
	).toHaveAttribute("data-widget-style", /color-surface/);
	await expect(color, "The calendar starts with its own color").toHaveValue(
		"surface",
	);
	await color.selectOption("peach");
	await picker.selectOption({ label: "Import preview" });

	// Assert
	await expect(
		color,
		"A temporary preference stays with its original panel",
	).toHaveValue("sky");
	await expect(
		page.getByText(/Display settings apply until reload/),
		"The browser reports failed persistence",
	).toBeVisible();
	await expect(
		page.getByRole("article", { name: "Import preview" }),
		"Changing a hidden panel keeps it hidden",
	).toBeHidden();
	await page.reload();
	await expect(
		page.getByRole("article", { name: "Calendar", exact: true }),
		"An unsaved color reverts on reload",
	).toHaveAttribute("data-widget-style", /color-surface/);
});

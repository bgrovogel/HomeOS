import type { Locator } from "@playwright/test";
import { routes } from "../src/shared/shell/dashboard-routes";
import { expect, test } from "./fixtures";

const screens = [
	{ width: 320, height: 720 },
	{ width: 390, height: 844 },
	{ width: 768, height: 1024 },
	{ width: 800, height: 1280 },
	{ width: 1024, height: 600 },
	{ width: 1280, height: 800 },
	{ width: 1600, height: 1000 },
];

async function checkCalendar(main: Locator) {
	const calendar = main.getByRole("region", { name: "Family calendar" });
	for (const mode of ["Week", "Month"]) {
		await calendar.getByRole("button", { name: mode, exact: true }).click();
		await expect(
			calendar.locator(".date-cell"),
			"Measure the selected period",
		).toHaveCount(mode === "Week" ? 7 : 42);
		await expect(
			calendar.locator("span.entry").first(),
			`Load read-only events in ${mode} before measuring`,
		).toBeVisible();
		const overflow = await calendar
			.locator(".date-cell")
			.evaluateAll(
				(cells) =>
					cells.filter((cell) => cell.scrollWidth > cell.clientWidth + 1)
						.length,
			);
		expect
			.soft(overflow, `${mode} events must fit inside their own dates`)
			.toBe(0);
	}
}

for (const screen of screens) {
	test(`all pages including the 3D house fit with 125% text and 125% display scale on ${screen.width} × ${screen.height}`, async ({
		page,
	}) => {
		// Arrange
		test.setTimeout(90_000);
		await page.setViewportSize(screen);
		await page.addInitScript(() =>
			localStorage.setItem("homeos.preview.scale.v1", "125"),
		);
		const main = page.locator("main");
		await page.goto("/");
		await page.addStyleTag({ content: "html { font-size: 125% !important; }" });

		// Act
		for (const route of routes) {
			await page.goto(`/#${route.id}`);
			await expect(main, "Select the requested screen").toHaveAttribute(
				"data-route",
				route.id,
			);
			await expect(
				main.getByRole("heading", { level: 1 }),
				"Load the view before measuring",
			).toBeVisible();
			if (route.id === "house") {
				await expect(
					main.locator("homeos-house"),
					"Wait for the house viewer",
				).toHaveAttribute("data-ready", "true", { timeout: 30000 });
			}
			await page.evaluate(async () => {
				await document.fonts.ready;
			});

			// Assert
			await expect(main, "Apply the saved maximum display scale").toHaveCSS(
				"zoom",
				"1.25",
			);
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			);
			expect
				.soft(overflow, `${route.label} must fit the viewport`)
				.toBeLessThanOrEqual(1);
			if (route.id === "calendar") await checkCalendar(main);
			if (route.id === "overview" && screen.width < 900) {
				const tabs = page.getByRole("navigation", { name: "Dashboard tabs" });
				await expect(tabs, "Measure the phone navigation").toBeVisible();
				const clipped = await tabs
					.locator("a, button")
					.evaluateAll(
						(labels) =>
							labels.filter((label) => label.scrollWidth > label.clientWidth)
								.length,
					);
				expect
					.soft(clipped, "Phone tab names should fit their touch targets")
					.toBe(0);
			}
		}
	});
}

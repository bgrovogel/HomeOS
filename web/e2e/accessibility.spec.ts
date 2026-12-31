import AxeBuilder from "@axe-core/playwright";
import { routes } from "../src/shared/shell/dashboard-routes";
import { expect, test } from "./fixtures";

for (const route of routes) {
	test(`${route.label} is accessible when opened directly`, async ({
		page,
	}) => {
		// Arrange
		await page.setViewportSize({ width: 375, height: 740 });
		// Act
		await page.goto(`/#${route.id}`);
		if (route.id === "settings") {
			await page.getByText("Display settings", { exact: true }).click();
			await page.getByText("Navigation order", { exact: true }).click();
		}
		if (route.id === "house") {
			await expect(
				page.locator("homeos-house[data-ready='true']"),
				"The House page should expose a ready signal before the accessibility scan",
			).toBeVisible();
		}
		// Assert
		await expect(
			page.getByRole("heading", { level: 1 }),
			"A direct link should open a page with one primary heading",
		).toHaveCount(1);
		const result = await new AxeBuilder({ page }).analyze();
		expect(
			result.violations,
			"The dashboard view should pass the automated axe checks",
		).toEqual([]);
	});
}

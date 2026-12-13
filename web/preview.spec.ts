import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("preview, accessibility and recovery on a narrow display", async ({
	page,
}) => {
	await page.setViewportSize({ width: 375, height: 740 });
	await page.goto("/");
	await page.getByLabel("Reference date").fill("2028-02-29");
	const button = page.getByRole("button", { name: "Preview dates" });
	await button.click();
	await expect(page.getByRole("status")).toHaveText(
		"Feb 22, 2028 – May 31, 2028",
	);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
	expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
	await page.route("**/api/**", (route) => route.fulfill({ status: 503 }), {
		times: 1,
	});
	await button.click();
	await expect(page.getByRole("status")).toContainText("try again");
	await button.click();
	await expect(page.getByRole("status")).toContainText("May 31");
});

for (const [width, height] of [
	[1280, 800],
	[800, 1280],
	[1024, 600],
] as const) {
	test.describe(`Pi kiosk viewport ${width}x${height}`, () => {
		test.use({ hasTouch: true, viewport: { width, height } });
		test("offers touch targets and survives a malformed response", async ({
			page,
		}) => {
			// Arrange
			await page.goto("/");
			const date = page.getByLabel("Reference date");
			const button = page.getByRole("button", { name: "Preview dates" });
			await date.fill("2028-02-29");
			await page.route(
				"**/api/**",
				(route) => route.fulfill({ json: { start: "invalid" } }),
				{ times: 1 },
			);
			// Act
			await button.tap();
			// Assert
			await expect(page.getByRole("status")).toContainText("try again");
			for (const control of [button, date]) {
				await expect(control).toBeInViewport({ ratio: 1 });
				const box = await control.boundingBox();
				expect(box?.height).toBeGreaterThanOrEqual(44);
				expect(box?.width).toBeGreaterThanOrEqual(44);
			}
			await button.tap();
			await expect(page.getByRole("status")).toContainText("May 31");
		});
	});
}

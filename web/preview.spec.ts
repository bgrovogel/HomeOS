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

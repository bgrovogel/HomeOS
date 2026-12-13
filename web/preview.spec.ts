import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { parseAgenda } from "./contract";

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

test("agenda matches legacy filtering, ordering and recurrence on synthetic events", async ({
	page,
	request,
}) => {
	// Arrange: isolate the two legacy pure functions without starting the dashboard.
	const html = readFileSync("../Household.html", "utf8");
	const start = html.indexOf("function repeatsOn(");
	const end = html.indexOf("function calendarMode(", start);
	expect(start).toBeGreaterThan(0);
	expect(end).toBeGreaterThan(start);
	await page.addScriptTag({
		content: `
 const db={events:[
 {id:"practice",name:"Practice",person:"Alex",time:"16:30",day:"2028-02-28",repeat:"daily",until:"2028-03-01",skip:["2028-02-29"]},
 {id:"lesson",name:"Lesson",person:"Sam",time:"09:00",day:"2028-02-29"}
 ]};
 const info={external:[{id:"holiday",name:"Holiday",person:"Family",time:"",day:"2028-02-29",remote:true}]};
 ${html.slice(start, end)}
 window.legacyAgenda=owner=>["2028-02-28","2028-02-29","2028-03-01"].flatMap(key=>eventsFor(key,owner).map(e=>({
 id:e.id,name:e.name,person:e.person,time:e.time?e.time+":00":null,occurrence:key,readOnly:!!e.remote
 })));
 `,
	});
	for (const owner of ["Everyone", "Alex", "Sam", "Guest"]) {
		const expected = await page.evaluate(
			(person) =>
				(
					window as Window & { legacyAgenda?: (o: string) => unknown }
				).legacyAgenda?.(person),
			owner,
		);
		// Act
		const response = await request.get("/api/v1/calendar/agenda", {
			params: { owner, day: "2028-02-28", days: 3 },
		});
		// Assert
		expect(response.ok()).toBe(true);
		expect(parseAgenda(await response.json())).toEqual(expected);
	}
});

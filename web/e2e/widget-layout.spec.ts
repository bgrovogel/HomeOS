import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

test("keyboard ordering keeps focus, hidden slots and the saved order", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#overview");
	await page.getByText("Panel order", { exact: true }).click();
	const position = page.getByLabel("Calendar widget position", { exact: true });

	// Act
	await position.press("ArrowDown");

	// Assert
	await expect(
		position,
		"Keyboard users can keep moving the same widget",
	).toBeFocused();
	await expect(
		position,
		"The hidden import panel still owns position one",
	).toHaveValue("3");
	await expect(
		page.getByRole("status").filter({ hasText: "Calendar moved" }),
		"Announce the new position",
	).toContainText("position 3");
	const scan = await new AxeBuilder({ page })
		.include("homeos-panel-order")
		.analyze();
	expect(scan.violations, "Expanded panel controls pass axe").toEqual([]);
	await page.reload();
	await expect(
		page.locator("main > article").nth(2),
		"The calendar keeps its position after reload",
	).toHaveAccessibleName("Calendar");
	await expect(
		page.locator("main > article").first(),
		"Moving other panels preserves hidden slots",
	).toBeHidden();
});

test("widget height and width persist independently until reset", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/#overview");
	await page.getByText("Display settings", { exact: true }).click();
	const height = page.getByLabel("Calendar height", { exact: true });
	const width = page.getByLabel("Calendar width", { exact: true });
	const calendar = page.getByRole("article", { name: "Calendar", exact: true });
	const fullWidth = (await calendar.boundingBox())?.width ?? 0;

	// Act
	await height.selectOption("short");
	await width.selectOption("compact");
	await page.reload();
	await page.getByText("Display settings", { exact: true }).click();

	// Assert
	await expect(height, "Height survives a width change and reload").toHaveValue(
		"short",
	);
	await expect(width, "Width survives reload").toHaveValue("compact");
	const short = await calendar.boundingBox();
	expect(short?.width, "Compact is still narrower than full").toBeLessThan(
		fullWidth,
	);
	expect(
		await calendar.evaluate((node) => node.scrollHeight > node.clientHeight),
		"The short calendar scrolls to its remaining content",
	).toBe(true);
	await calendar.press("End");
	await expect
		.poll(() => calendar.evaluate((node) => node.scrollTop), {
			message: "Keyboard scrolling reaches content in a short panel",
		})
		.toBeGreaterThan(0);
	await page.setViewportSize({ width: 320, height: 720 });
	await page.getByLabel("Display scale", { exact: true }).selectOption("125");
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
		"Short panels and sizing controls fit narrow screens at 125%",
	).toBe(true);
	await page.getByText("Panel order", { exact: true }).click();
	const minTarget = await page
		.locator("homeos-panel-order .grip, homeos-panel-order select")
		.evaluateAll((nodes) =>
			Math.min(
				...nodes.map((node) => {
					const rect = node.getBoundingClientRect();
					return Math.min(rect.width, rect.height);
				}),
			),
		);
	expect(
		minTarget,
		"Position and movement have 44px targets on a scaled phone",
	).toBeGreaterThanOrEqual(44);
	await height.selectOption("tall");
	expect(
		(await calendar.boundingBox())?.height,
		"Tall increases the rendered height",
	).toBeGreaterThan(short?.height ?? 0);
	await expect(width, "Changing height preserves width").toHaveValue("compact");
	await page.getByRole("button", { name: "Reset layout" }).click();
	await expect(height, "Reset restores content sizing").toHaveValue("auto");
	await expect(width, "Reset restores full width").toHaveValue("full");
});

test.describe("touch layout", () => {
	test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

	test("holding a grip near the bottom reaches the last position", async ({
		page,
	}) => {
		// Arrange
		await page.setViewportSize({ width: 390, height: 600 });
		await page.goto("/#overview");
		await page.getByText("Panel order", { exact: true }).tap();
		const grip = page.getByTitle("Drag Calendar", { exact: true });
		const start = await grip.evaluate((node) => {
			node.scrollIntoView({ block: "center" });
			const bounds = node.getBoundingClientRect();
			return {
				x: bounds.left + bounds.width / 2,
				y: bounds.top + bounds.height / 2,
			};
		});
		const session = await page.context().newCDPSession(page);
		const rows = page
			.getByRole("list", { name: "Overview order" })
			.getByRole("listitem");

		// Act
		await session.send("Input.dispatchTouchEvent", {
			type: "touchStart",
			touchPoints: [start],
		});
		await session.send("Input.dispatchTouchEvent", {
			type: "touchMove",
			touchPoints: [{ x: start.x, y: 520 }],
		});
		await expect(
			rows.last(),
			"The last row is highlighted when it scrolls beneath the grip",
		).toHaveClass(/destination/);
		await session.send("Input.dispatchTouchEvent", {
			type: "touchEnd",
			touchPoints: [],
		});

		// Assert
		await expect(
			rows.last(),
			"Lifting the finger commits the last slot",
		).toContainText("Calendar");
	});
	test("dragging moves a widget and cancelling leaves the order intact", async ({
		page,
	}) => {
		// Arrange
		await page.goto("/#overview");
		await page.getByText("Panel order", { exact: true }).tap();
		const handle = page.getByTitle("Drag Calendar", { exact: true });
		await handle.waitFor();
		await handle.evaluate((node) => node.scrollIntoView({ block: "center" }));
		const session = await page.context().newCDPSession(page);
		const gesture = async (cancel: boolean) => {
			const start = await handle.evaluate((node) => {
				const rect = node.getBoundingClientRect();
				return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
			});
			const target = await page
				.getByTitle("Drag Reward points", { exact: true })
				.evaluate((node) => node.getBoundingClientRect().top + 18);
			await session.send("Input.dispatchTouchEvent", {
				type: "touchStart",
				touchPoints: [start],
			});
			await session.send("Input.dispatchTouchEvent", {
				type: "touchMove",
				touchPoints: [{ x: start.x, y: target }],
			});
			await session.send("Input.dispatchTouchEvent", {
				type: cancel ? "touchCancel" : "touchEnd",
				touchPoints: [],
			});
		};
		const position = page.getByLabel("Calendar widget position", {
			exact: true,
		});
		// Act
		await gesture(true);
		// Assert
		await expect(position, "Cancelled drag does not reorder").toHaveValue("2");
		await gesture(false);
		await expect(
			position,
			"The drop row receives the dragged panel",
		).toHaveValue("4");
		await page.reload();
		await expect(
			page.locator("main > article").nth(3),
			"Touch movement is saved on this display",
		).toHaveAccessibleName("Calendar");
	});
});

test("repositioning an in-progress widget preserves its draft and keyboard access", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#overview");
	await page.getByText("Display settings", { exact: true }).click();
	await page
		.getByRole("checkbox", { name: "Show Import preview on Overview" })
		.check();
	await page
		.getByLabel("Import preview height", { exact: true })
		.selectOption("short");
	const date = page.getByLabel("Reference date");
	await date.fill("2028-02-29");
	await page.getByText("Panel order", { exact: true }).click();

	// Act
	await page
		.getByLabel("Import preview widget position", { exact: true })
		.selectOption("5");

	// Assert
	await expect(
		page.locator("main > article").nth(4),
		"The requested middle slot is used",
	).toHaveAccessibleName("Import preview");
	await expect(
		date,
		"Reordering a resized panel preserves its input",
	).toHaveValue("2028-02-29");
	await date.focus();
	await expect(date, "The draft remains reachable by keyboard").toBeFocused();
});

test("a held grip scrolls toward offscreen rows and Escape cancels", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 320, height: 600 });
	await page.goto("/#overview");
	await page.getByText("Panel order", { exact: true }).click();
	const grip = page.getByTitle("Drag Calendar", { exact: true });
	await grip.evaluate((node) => node.scrollIntoView({ block: "center" }));
	const start = await page.evaluate(() => scrollY);

	// Act
	await grip.hover();
	await page.mouse.down();
	await page.mouse.move(88, 522);
	await expect
		.poll(() => page.evaluate(() => scrollY), {
			message: "Holding near the lower edge reveals new rows",
		})
		.toBeGreaterThan(start);
	await page.keyboard.press("Escape");
	await page.mouse.up();

	// Assert
	await expect(
		page.getByLabel("Calendar widget position", { exact: true }),
		"Cancelling a long drag keeps the original slot",
	).toHaveValue("2");
});

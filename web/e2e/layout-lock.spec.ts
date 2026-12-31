import { expect, test } from "./fixtures";

test("a locked display can switch boards and reload without exposing layout tools", async ({
	page,
}) => {
	// Arrange
	await page.goto("/#overview");
	await page.getByText("Manage dashboards", { exact: true }).click();
	await page.getByLabel("Dashboard name", { exact: true }).fill("Kitchen");
	await page.getByRole("button", { name: "New dashboard" }).click();
	const active = page.getByLabel("Active dashboard", { exact: true });
	const hold = page.getByRole("button", { name: "Hold to edit" });

	// Act
	await page.getByRole("button", { name: "Lock layout", exact: true }).click();
	await active.selectOption({ label: "Overview" });
	await page.reload();
	await page.getByText("Display settings", { exact: true }).click();

	// Assert
	await expect(hold, "Reload honors the local lock").toBeVisible();
	await expect(
		active.locator("option:checked"),
		"Switches persist while locked",
	).toHaveText("Overview");
	await expect(
		active.locator("option"),
		"Both dashboards remain available",
	).toHaveCount(2);
	await expect(
		page.getByText("Manage dashboards", { exact: true }),
		"Dashboard changes are unavailable",
	).toHaveCount(0);
	await expect(
		page.getByText("Panel order", { exact: true }),
		"Panels cannot move",
	).toHaveCount(0);
	await expect(
		page.getByLabel("Panel spacing"),
		"Spacing cannot change",
	).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Reset layout" }),
		"Reset is unavailable",
	).toHaveCount(0);
	await expect(
		page.getByLabel("Theme", { exact: true }),
		"Accessibility settings still work",
	).toBeVisible();
	await page.goto("/#settings");
	await expect(
		page.getByText("Navigation order", { exact: true }),
		"Navigation stays in place",
	).toHaveCount(0);
	await expect(hold, "The same display lock applies in Settings").toBeVisible();
});

test("short taps cancel and a deliberate keyboard hold allows temporary edits", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	await page.goto("/#overview");
	await page.getByRole("button", { name: "Lock layout", exact: true }).click();
	const hold = page.getByRole("button", { name: "Hold to edit" });
	const edit = page.getByRole("button", { name: "Edit widgets" });

	// Act
	await hold.focus();
	await page.clock.pauseAt(
		new Date((await page.evaluate(() => Date.now())) + 500),
	);
	await page.keyboard.down("Enter");
	await page.clock.fastForward(1700);
	await page.keyboard.up("Enter");
	await expect(hold, "A partial hold must not unlock").toBeVisible();
	await page.clock.resume();
	await hold.click();
	await page.clock.fastForward(2100);
	await expect(hold, "Tapping cannot unlock").toBeVisible();
	await hold.focus();
	await page.keyboard.down("Space");
	await page.clock.fastForward(2100);
	await page.keyboard.up("Space");
	await expect(edit, "Holding Space restores editing").toBeVisible();
	await page.clock.fastForward(240000);
	await edit.click();
	await page.clock.fastForward(61000);
	await expect(edit, "Using the editor extends the timeout").toBeVisible();
	await page.clock.fastForward(240000);

	// Assert
	await expect(hold, "Five idle minutes lock the layout again").toBeVisible();
	await expect(edit, "The widget editor closes when time expires").toHaveCount(
		0,
	);
	await expect(
		page.getByRole("button", { name: "Reset layout" }),
		"Open settings lose their edits",
	).toHaveCount(0);
});

test("a wall display can turn off protection after a deliberate pointer hold", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	await page.goto("/#overview");
	await page.getByRole("button", { name: "Lock layout", exact: true }).click();
	const hold = page.getByRole("button", { name: "Hold to edit" });
	await hold.hover();

	// Act
	await page.mouse.down();
	await page.clock.fastForward(2100);
	await page.mouse.up();
	await page.getByRole("button", { name: "Turn off layout lock" }).click();
	await page.reload();

	// Assert
	await expect(
		page.getByRole("button", { name: "Edit widgets" }),
		"Turning off protection persists",
	).toBeVisible();
});

test("dragging away on a touch screen cancels a captured hold", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	await page.goto("/#overview");
	await page.getByRole("button", { name: "Lock layout", exact: true }).click();
	const hold = page.getByRole("button", { name: "Hold to edit" });
	await hold.scrollIntoViewIfNeeded();
	const box = await hold.boundingBox();
	if (!box) throw new Error("Hold button unavailable");
	const session = await page.context().newCDPSession(page);
	const point = { x: box.x + 10, y: box.y + 10 };

	// Act
	await session.send("Input.dispatchTouchEvent", {
		type: "touchStart",
		touchPoints: [point],
	});
	await session.send("Input.dispatchTouchEvent", {
		type: "touchMove",
		touchPoints: [{ ...point, x: box.x - 10 }],
	});
	await page.clock.fastForward(2100);
	await session.send("Input.dispatchTouchEvent", {
		type: "touchEnd",
		touchPoints: [],
	});

	// Assert
	await expect(hold, "Sliding away cannot activate editing").toBeVisible();
});

test("the preference applies to existing tabs but editing stays in the requesting tab", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	await page.goto("/#overview");
	const second = await page.context().newPage();
	await second.goto("/#settings");
	await second
		.getByRole("button", { name: "Lock layout", exact: true })
		.waitFor();
	const hold = page.getByRole("button", { name: "Hold to edit" });

	// Act
	await second
		.getByRole("button", { name: "Lock layout", exact: true })
		.click();
	await hold.focus();
	await page.keyboard.down("Space");
	await page.clock.fastForward(2100);
	await page.keyboard.up("Space");

	const relock = page.getByRole("button", { name: "Lock now" });

	// Assert
	await expect(relock, "The editor unlocks in this tab").toBeVisible();
	await expect(
		second.getByRole("button", { name: "Hold to edit" }),
		"The other tab keeps the lock",
	).toBeVisible();
	await page.evaluate(() =>
		document.dispatchEvent(new Event("visibilitychange")),
	);
	await expect(hold, "Leaving the page ends temporary editing").toBeVisible();
	await second.close();
});

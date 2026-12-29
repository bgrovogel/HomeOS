import { expect, test } from "./fixtures";

test("recover hidden panels without resetting the layout", async ({ page }) => {
	// Arrange
	await page.setViewportSize({ width: 320, height: 800 });
	await page.goto("/");
	const settings = page.getByText("Display settings", { exact: true });
	await settings.click();
	const width = page.getByLabel("Calendar width", { exact: true });
	await width.selectOption("compact");
	await page.getByLabel("Show Calendar on Overview").uncheck();
	await page.getByLabel("Show Groceries left on Overview").uncheck();

	// Act
	await page.reload();
	const summary = page
		.locator("summary")
		.filter({ hasText: "Display settings" });
	await expect(summary, "Collapsed settings flag hidden panels").toContainText(
		"3 panels hidden",
	);
	await summary.press("Enter");
	await expect(
		page.getByText(/^Hidden on Overview:/),
		"Name the missing panels",
	).toContainText("Calendar");
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth),
		"Fit a small phone",
	).toBeLessThanOrEqual(320);
	await page.getByRole("button", { name: "Show all panels" }).press("Space");

	// Assert
	await expect(summary, "Keep keyboard focus after recovery").toBeFocused();
	await expect(summary, "No panels are hidden").toHaveText("Display settings");
	await expect(width, "Recovering panels preserves custom widths").toHaveValue(
		"compact",
	);
	await page.reload();
	await expect(
		page.getByRole("article", { name: "Calendar", exact: true }),
		"Calendar stays visible",
	).toBeVisible();
	await expect(
		page.getByRole("article", { name: "Groceries left", exact: true }),
		"Groceries left stay visible",
	).toBeVisible();
});

test("settings use the shared controls without overflowing narrow or wide screens", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/#settings/home-assistant");
	const main = page.getByRole("main");

	// Act
	for (const title of ["Panel order", "Display settings", "Navigation order"]) {
		await main.getByText(title, { exact: true }).click();
	}

	// Assert
	await main.getByLabel("Display scale", { exact: true }).selectOption("125");
	const firstPanel = main.getByRole("button", { name: "Calendar first" });
	await firstPanel.focus();
	await page.keyboard.press("Space");
	await expect(
		firstPanel,
		"Keyboard selection should mark the first panel as pressed",
	).toHaveAttribute("aria-pressed", "true");
	await expect(
		main.getByRole("checkbox", { name: "Show Calendar on Overview" }),
		"Reordering keeps the calendar visible",
	).toBeChecked();
	for (const width of [320, 390, 1280]) {
		await page.setViewportSize({ width, height: 800 });
		const theme = main.locator("hos-field #display-theme");
		await expect(
			theme,
			"Theme selection should use the shared labelled field",
		).toHaveAccessibleName("Theme");
		await expect(
			main.locator("hos-button button").filter({ hasText: "Reset layout" }),
			"Layout reset should be a shared action",
		).toBeVisible();
		const sizes = await main
			.locator(
				".display-settings select, .view-customize button, .display-settings button",
			)
			.evaluateAll((nodes) =>
				nodes.map((node) => node.getBoundingClientRect().height),
			);
		expect(
			Math.min(...sizes),
			"Every settings action needs a full touch target",
		).toBeGreaterThanOrEqual(44);
		expect(
			await main.evaluate(
				(element) => element.scrollWidth <= element.clientWidth,
			),
			"The settings view must fit the screen",
		).toBe(true);
	}
});

test("the overview leads to calendar setup inside Settings", async ({
	page,
}) => {
	// Arrange
	await page.goto("/");

	// Act
	await page.getByRole("link", { name: "Set up HomeOS" }).click();
	await page.getByRole("link", { name: "Connect a calendar" }).click();

	// Assert
	await expect(
		page.getByRole("heading", { name: "Settings", level: 1 }),
		"Connection setup should stay in HomeOS Settings",
	).toBeVisible();
	await expect(
		page.getByRole("combobox", { name: "Provider", exact: true }),
		"Starting calendar setup should reveal the provider form",
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Link sample calendar" }),
		"The Development preview should offer a sample connection",
	).toBeVisible();

	await page
		.getByRole("combobox", { name: "Provider", exact: true })
		.selectOption("Apple");
	await page
		.getByRole("region", { name: "Calendar connections" })
		.getByLabel("Calendar owner")
		.fill("Setup fixture");
	await page.getByRole("button", { name: "Link sample calendar" }).click();
	const remove = page.getByRole("button", {
		name: "Remove Apple for Setup fixture",
	});
	await expect(
		remove,
		"The new connection should appear in Settings",
	).toBeVisible();
	const navigation = page.getByRole("navigation", { name: "Dashboard" });
	await navigation.getByRole("link", { name: "Calendar", exact: true }).click();
	const owner = page
		.getByRole("region", { name: "Family calendar" })
		.getByLabel("Profile");
	await expect(
		owner.getByRole("option", { name: "Setup fixture" }),
		"The Calendar owner filter should refresh without reloading the page",
	).toHaveCount(1);
	await navigation.getByRole("link", { name: "Settings", exact: true }).click();
	await page.getByRole("link", { name: "Connect a calendar" }).click();
	page.once("dialog", (confirmation) => confirmation.accept());
	await remove.click();
	await expect(
		remove,
		"A disconnected calendar should leave the list",
	).toBeHidden();
	await navigation.getByRole("link", { name: "Calendar", exact: true }).click();
	await expect(
		owner.getByRole("option", { name: "Setup fixture" }),
		"Removing the connection should refresh the Calendar without a reload",
	).toHaveCount(0);
});

test("the Local settings explain how to connect Home Assistant", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({ json: { profile: "Local", calendar: true, owners: [] } }),
	);
	await page.setViewportSize({ width: 320, height: 720 });

	// Act
	await page.goto("/#settings/home-assistant");
	await page
		.getByText("How to connect Home Assistant", { exact: true })
		.click();

	// Assert
	await expect(
		page.getByRole("link", { name: "Home Assistant help with access tokens" }),
		"Setup help should link to the official provider instructions",
	).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth > innerWidth,
	);
	expect(overflow, "The setup screen should fit a narrow phone").toBe(false);
});

test("dashboard controls stay available without crowding the header", async ({
	page,
}) => {
	// Arrange
	await page.goto("/");

	// Act
	const customize = page.getByText("Panel order", { exact: true });
	await expect(
		page.getByRole("button", { name: "Calendar first" }),
		"Panel reordering should start collapsed",
	).toBeHidden();
	await customize.click();

	// Assert
	await expect(
		page.getByRole("button", { name: "Calendar first" }),
		"Expanding Panel order should reveal the existing layout controls",
	).toBeVisible();
});

test("a rejected pairing in a second tab preserves the first display's revocable access", async ({
	page,
	context,
}) => {
	// Arrange
	let grant = "";

	let publishedEarly = false;
	await context.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await context.route("**/api/v1/camera-pilot/session", async (route) => {
		const request = route.request();
		if (request.method() === "POST") {
			if (request.postDataJSON().trusted) {
				publishedEarly = await page.evaluate(
					() => localStorage.getItem("homeos.cameraPilot.proof") !== null,
				);
				grant = request.postDataJSON().proof;
				return route.fulfill({ status: 204 });
			}
			await page
				.getByRole("button", { name: "Remove camera access" })
				.waitFor();
			return route.fulfill({ status: 401 });
		}
		const allowed =
			grant && request.headers()["x-homeos-camera-proof"] === grant;
		if (request.method() === "DELETE" && allowed) grant = "";
		return route.fulfill({
			status: allowed ? 204 : 401,
			headers: grant ? { "X-HomeOS-Camera-Access": "trusted" } : {},
		});
	});
	const settings = "/#settings/home-assistant";
	await page.goto(settings);
	const second = await context.newPage();
	await second.goto(settings);
	const button = { name: "Pair this browser" };
	await second.getByLabel("One-time code").fill("a".repeat(48));
	await page.getByLabel("One-time code").fill("b".repeat(48));
	await page.getByRole("checkbox", { name: "Trust this display" }).check();
	const removal = page.getByRole("button", { name: "Remove camera access" });
	const region = page.getByRole("region", { name: "Camera pilot access" });

	// Act
	const refused = second.waitForResponse(
		(response) =>
			response.status() === 401 &&
			response.request().method() === "POST" &&
			response.url().endsWith("/camera-pilot/session"),
	);
	const pending = second.waitForRequest(
		(request) =>
			request.method() === "POST" &&
			request.url().endsWith("/camera-pilot/session"),
	);
	await second.getByRole("button", button).click();
	await pending;
	await page.getByRole("button", button).click();
	await expect(removal, "The first display is paired").toBeVisible();
	await refused;
	await second.close();
	await page.bringToFront();
	await page.reload();

	// Assert
	await expect(
		region.getByRole("status"),
		"Rejected pairing leaves the approval in place",
	).toContainText("Trusted display");
	expect(publishedEarly, "New proof is private until enrollment succeeds").toBe(
		false,
	);
	const revoked = page.waitForResponse(
		(response) =>
			response.request().method() === "DELETE" &&
			response.url().endsWith("/camera-pilot/session"),
	);
	await removal.click();
	expect(
		(await revoked).status(),
		"Revocation reaches the server with the approved credential",
	).toBe(204);
	await expect(
		region.getByRole("status"),
		"The surviving approval can still be removed",
	).toContainText("unpaired");
	expect(grant, "The server accepted removal with its original proof").toBe("");
});

test("removing display trust clears the camera wall in another tab", async ({
	page,
	context,
}) => {
	// Arrange
	await context.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await context.route("**/api/v1/camera-pilot/session", (route) =>
		route.fulfill({
			status: 204,
			headers: { "X-HomeOS-Camera-Access": "trusted" },
		}),
	);
	await context.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({
			json: [{ key: "a".repeat(64), name: "Entry", live: true }],
		}),
	);
	await page.addInitScript(() =>
		localStorage.setItem("homeos.cameraPilot.proof", "a".repeat(48)),
	);
	await page.goto("/#settings/home-assistant");
	const removal = page.getByRole("button", { name: "Remove camera access" });
	await expect(
		removal,
		"The original browser is paired before another tab opens",
	).toBeVisible();
	const wall = await context.newPage();
	await wall.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) =>
		route.fulfill({
			path: "src/features/cameras/demo/entrance.png",
			contentType: "image/png",
		}),
	);
	const ready = wall.waitForResponse(
		(response) =>
			response.url().endsWith("/camera-pilot/cameras") && response.ok(),
	);
	await wall.goto("/#cameras");
	await ready;
	const entry = wall.getByRole("article", { name: "Entry" });
	await expect(
		entry,
		"The other tab displays the approved camera",
	).toBeVisible();

	// Act
	await page.getByRole("button", { name: "Remove camera access" }).click();

	// Assert
	await expect(
		entry,
		"Removing trust discards previously rendered camera tiles",
	).toHaveCount(0);
	await expect(
		wall.getByText(/Camera access changed in another tab/i).first(),
		"The wall explains why playback ended",
	).toBeVisible();
	await wall.close();
});

test("a trusted camera display works without tab storage until Settings revokes it", async ({
	page,
}) => {
	// Arrange
	let approved = "";
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.route("**/api/v1/camera-pilot/session", (route) => {
		const request = route.request();
		if (request.method() === "POST" && request.postDataJSON().trusted === true)
			approved = request.postDataJSON().proof;
		const allowed =
			approved && request.headers()["x-homeos-camera-proof"] === approved;
		if (request.method() === "DELETE" && allowed) approved = "";
		return route.fulfill({
			status: allowed || request.method() === "POST" ? 204 : 401,
			headers: approved ? { "X-HomeOS-Camera-Access": "trusted" } : {},
		});
	});
	await page.goto("/#settings/home-assistant");
	const panel = page.getByRole("region", { name: "Camera pilot access" });

	// Act
	await panel.getByLabel("One-time code").fill("0123456789abcdef".repeat(3));
	await panel
		.getByRole("checkbox", { name: "Trust this display" })
		.check({ timeout: 3000 });
	await panel.getByRole("button", { name: "Pair this browser" }).click();

	// Assert
	await expect(
		panel.getByRole("status"),
		"Settings identifies a trusted display",
	).toContainText("Trusted display");
	await page.evaluate(() => sessionStorage.clear());
	await page.reload();
	await expect(
		panel.getByRole("status"),
		"Access outlives the original tab storage",
	).toContainText("Trusted display");
	await panel.getByRole("button", { name: "Remove camera access" }).click();
	await expect(
		panel.getByRole("status"),
		"Revoke removes the grant",
	).toHaveText("This browser is unpaired.");
	expect(
		approved,
		"The server receives the matching proof for revocation",
	).toBe("");
	await expect(
		panel.getByRole("checkbox", { name: "Trust this display" }),
		"New sessions default to temporary access",
	).not.toBeChecked();
});

test("local camera viewer pairing stays in Settings", async ({ page }) => {
	// Arrange
	let paired = false;
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.route("**/api/v1/camera-pilot/session", (route) => {
		const method = route.request().method();
		if (method === "POST") paired = true;
		if (method === "DELETE") paired = false;
		return route.fulfill({ status: method === "DELETE" || paired ? 204 : 401 });
	});
	await page.goto("/#settings/home-assistant");
	const panel = page.getByRole("region", { name: "Camera pilot access" });

	// Act
	await panel.getByLabel("One-time code").fill("0123456789abcdef".repeat(3));
	await panel.getByRole("button", { name: "Pair this browser" }).click();

	// Assert
	await expect(
		panel.getByRole("status"),
		"Pairing should be confirmed in Settings",
	).toHaveText("This browser is paired.");
	await page.reload();
	await expect(
		panel.getByRole("status"),
		"A reload should preserve the active browser session",
	).toHaveText("This browser is paired.");
	await panel.getByRole("button", { name: "Remove camera access" }).click();
	await expect(
		panel.getByRole("status"),
		"Revoking should return the browser to its unpaired state",
	).toHaveText("This browser is unpaired.");
});

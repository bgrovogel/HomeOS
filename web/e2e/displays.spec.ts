import { expect, test } from "./fixtures";

test("the operator can grant a camera to another display and confirm removal", async ({
	page,
}) => {
	// Arrange
	const code = "1".repeat(48);
	const key = "a".repeat(64);
	const id = "cafefeed-1111-4444-aaaa-111111111111";
	const version = "aaaabbbb-1111-4444-aaaa-111111111111";
	const initial = [
		{
			name: "Workshop",
			cameras: [] as string[],
			id,
			version,
			here: false,
			trusted: true,
		},
	];
	const [row] = initial;
	if (!row) throw new Error("Missing display");
	let displays = initial;
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.route("**/api/v1/camera-pilot/session", (route) =>
		route.fulfill({ status: 401 }),
	);
	await page.route("**/api/v1/camera-pilot/displays**", (route) => {
		const request = route.request();
		if (request.headers()["x-homeos-display-manager"] !== code)
			return route.fulfill({ status: 401 });
		if (request.method() === "GET")
			return route.fulfill({
				json: { displays, cameras: [{ key, name: "Entry" }] },
			});
		if (request.method() === "PUT") {
			const body = request.postDataJSON();
			displays = [{ ...row, name: body.name, cameras: body.cameras }];
		} else if (
			request.method() === "DELETE" &&
			request.headers()["if-match"] === `"${version}"`
		)
			displays = [];
		return route.fulfill({ status: 204 });
	});
	await page.goto("/#settings/home-assistant");

	// Act
	await page.setViewportSize({ width: 390, height: 844 });
	const pairing = page.getByRole("region", { name: "Camera pilot access" });
	const management = page.getByRole("region", { name: "Paired displays" });
	await expect(
		pairing.locator("hos-field input"),
		"The pairing code should use the shared themed field",
	).toHaveAccessibleName("One-time code");
	await expect(
		pairing.locator("hos-button button"),
		"The paired wall must offer a full-sized primary action",
	).toHaveClass(/hos-button-primary/);
	await expect(
		management.locator("hos-field input"),
		"The operator code should use the same field",
	).toHaveAccessibleName("Display management code");
	await expect(
		management.locator("hos-button button"),
		"The host's management action should be easy to spot",
	).toHaveClass(/hos-button-primary/);
	await page.getByLabel("Display management code").fill(code);
	await page.getByRole("button", { name: "Manage displays" }).click();
	await expect(
		management.locator("hos-field input"),
		"Display names keep the standard focus and surface treatment",
	).toHaveAccessibleName("Display name");
	for (const width of [390, 1280]) {
		await page.setViewportSize({ width, height: 800 });
		const fits = await management.evaluate(
			(element) => element.scrollWidth <= element.clientWidth,
		);
		expect(
			fits,
			"The permission editor must fit its column on a phone and a wall",
		).toBe(true);
		const rowHeight = await management
			.getByLabel("Entry", { exact: true })
			.evaluate(
				(element) =>
					element.closest("label")?.getBoundingClientRect().height ?? 0,
			);
		expect(
			rowHeight,
			"The whole camera row should be a touch target",
		).toBeGreaterThanOrEqual(44);
	}
	await page.getByLabel("Display name").fill("Kitchen");
	await page.getByLabel("Entry", { exact: true }).check();
	await page.getByRole("button", { name: "Refresh" }).click();
	await expect(
		page.getByLabel("Display name"),
		"Refresh must discard a draft rename",
	).toHaveValue(row.name);
	await expect(
		page.getByLabel("Entry", { exact: true }),
		"Refresh must discard unsaved permissions",
	).not.toBeChecked();
	await page.getByLabel("Display name").fill("Kitchen");
	await page.getByLabel("Entry", { exact: true }).check();
	await page.getByRole("button", { name: "Save access" }).click();

	// Assert
	await expect(
		page.getByText("Access saved."),
		"Saving should confirm the grant",
	).toBeVisible();
	await expect(
		page.getByLabel("Entry", { exact: true }),
		"The host should retain the selected camera",
	).toBeChecked();
	await expect(
		page.getByLabel("Display name"),
		"The edited name should survive a registry refresh",
	).toHaveValue("Kitchen");
	await page.getByRole("button", { name: "Revoke display" }).click();
	await page.getByRole("button", { name: "Confirm removal" }).click();
	await expect(
		page.getByText("No paired displays."),
		"Removal should refresh the list",
	).toBeVisible();
});
test("a running wall drops the last thumbnail when its grant changes", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.addInitScript(() =>
		sessionStorage.setItem(
			"homeos.cameraPilot.proof",
			"1234567890abcdef".repeat(3),
		),
	);

	let allowed = true;
	const camera = { key: "b".repeat(64), name: "Study", live: true };
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({
			headers: { "X-HomeOS-Display-Version": allowed ? "old" : "new" },
			json: allowed ? [camera] : [],
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) =>
		route.fulfill({
			path: "src/features/cameras/demo/entrance.png",
			contentType: "image/png",
		}),
	);
	await page.route("**/api/v1/camera-pilot/session", (route) =>
		route.fulfill({
			status: 204,
			headers: { "X-HomeOS-Display-Version": "new" },
		}),
	);
	await page.goto("/#cameras");
	const tile = page.getByText("Study", { exact: true }).first();
	await expect(tile, "The original grant should show the camera").toBeVisible();
	// Act
	allowed = false;
	// Assert
	await expect(
		tile,
		"Without refreshing, the camera should be removed",
	).toBeHidden({ timeout: 12000 });
});

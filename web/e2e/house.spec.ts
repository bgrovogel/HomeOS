import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const webglArguments = [
	"--enable-unsafe-swiftshader",
	"--use-angle=swiftshader",
];

test.use({ launchOptions: { args: webglArguments } });

async function expectStoppedFan(stage: Locator) {
	await expect
		.poll(async () => Number(await stage.getAttribute("data-frames")), {
			message:
				"The renderer must draw frames before testing whether it has stopped",
			timeout: 10000,
		})
		.toBeGreaterThan(0);
	await expect
		.poll(
			async () => {
				const first = Number(await stage.getAttribute("data-frames"));
				await stage.page().waitForTimeout(1000);
				return Number(await stage.getAttribute("data-frames")) === first;
			},
			{
				timeout: 10000,
				message: "A live reduced-motion setting should stop the fan animation",
			},
		)
		.toBe(true);
}

async function openHouse(page: Page) {
	await page.goto("/#house");
	await expect(
		page.getByRole("heading", { level: 1, name: "3D house" }),
		"The 3D house route should open with its primary heading",
	).toBeVisible();
	await expect(
		page.locator("homeos-house[data-ready='true']"),
		"The House page should expose a ready signal that does not wait for WebGL",
	).toBeVisible();
}

async function traceHouseRequests(page: Page) {
	await page.setViewportSize({ width: 1024, height: 768 });
	await openHouse(page);
	await expect(
		page.locator("[data-renderer]"),
		"The scene should start the WebGL renderer",
	).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
	const origin = new URL(page.url()).origin;
	const requests: string[] = [];
	const sockets: string[] = [];
	page.on("request", (request) => {
		const target = new URL(request.url());
		if (target.origin !== origin || target.pathname.startsWith("/api/"))
			requests.push(`${request.method()} ${request.url()}`);
	});
	page.on("websocket", (socket) => sockets.push(socket.url()));
	return { requests, sockets };
}

async function pressControls(page: Page, names: readonly string[]) {
	for (const name of names)
		await page.getByRole("button", { name, exact: true }).click();
}

function expectNoServiceRequests(trace: {
	requests: string[];
	sockets: string[];
}) {
	expect(
		trace.requests,
		"Simulated controls must not call the API, Home Assistant or any device",
	).toEqual([]);
	expect(trace.sockets, "Simulated controls must not open a WebSocket").toEqual(
		[],
	);
}

test.describe("3D house with WebGL", () => {
	test.use({ reducedMotion: "reduce" });

	test("renders the lazily loaded scene with simulated controls", async ({
		page,
	}) => {
		// Arrange
		const scripts: string[] = [];
		page.on("request", (request) => {
			if (request.resourceType() === "script") scripts.push(request.url());
		});
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto("/");
		const initialScripts = scripts.length;
		// Act
		await page.getByRole("link", { name: "3D house" }).click();
		// Assert
		await expect(
			page.locator("[data-renderer]"),
			"The scene should start the WebGL renderer",
		).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
		expect(
			scripts.length,
			"The 3D scene and renderer should load as separate lazy scripts",
		).toBeGreaterThan(initialScripts);
		await expect(
			page.getByText("All controls are simulated"),
			"The view should say that no real device is controlled",
		).toBeVisible();
	});

	test("controls rooms, devices, scenes and climate", async ({ page }) => {
		// Arrange
		await openHouse(page);
		const percent = page.getByTestId("room-level");
		const count = page.getByTestId("lit-count");
		// Act
		await page.getByLabel("Select room").selectOption({ label: "Kitchen" });
		await page.getByRole("button", { name: "Light", exact: true }).click();
		// Assert
		await expect(percent, "Light switches the room to 95 percent").toHaveText(
			"95%",
		);
		await expect(count, "One room light should be on").toHaveText(
			"1 of 19 lights on",
		);
		await page.getByLabel("Brightness").fill("40");
		await expect(percent, "The brightness slider dims the room").toHaveText(
			"40%",
		);
		await page.getByRole("button", { name: "Evening" }).click();
		await expect(count, "Evening lights the six legacy rooms").toHaveText(
			"6 of 19 lights on",
		);
		await page.getByRole("button", { name: "All lights off" }).click();
		await expect(count, "All lights off clears every room").toHaveText(
			"0 of 19 lights on",
		);
		const fan = page.getByRole("button", { name: "Fan" });
		await expect(
			fan,
			"The fan starts on as in the legacy demo",
		).toHaveAttribute("aria-pressed", "true");
		await fan.click();
		await expect(fan, "The fan toggles off").toHaveAttribute(
			"aria-pressed",
			"false",
		);
		await page.getByRole("button", { name: "Open garage" }).click();
		await expect(
			page.getByRole("button", { name: "Close garage" }),
			"The garage door toggles open",
		).toBeVisible();
		await page.getByRole("button", { name: "Raise temperature" }).click();
		await expect(
			page.getByTestId("temperature"),
			"The simulated thermostat rises by one degree",
		).toHaveText("73°F");
		await page.getByRole("button", { name: "Lower shades" }).click();
		await expect(
			page.getByRole("button", { name: "Raise shades" }),
			"The shades toggle and the view moves into the family room",
		).toBeVisible();
		await expect(
			page.getByTestId("guided-place"),
			"Lowering the shades shows them from the family room viewpoint",
		).toHaveText("Family room");
	});

	test("walks through guided views by touch and keyboard", async ({ page }) => {
		// Arrange
		await openHouse(page);
		const walk = page.getByRole("button", { name: "Walk" });
		const place = page.getByTestId("guided-place");
		// Act
		await walk.click();
		// Assert
		await expect(place, "Walk starts in the family room").toHaveText(
			"Family room",
		);
		await expect(walk, "Walk is shown as active").toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await expect(
			page.getByRole("button", { name: "Labels" }),
			"Room labels do not apply inside the walkthrough",
		).toBeHidden();
		await page.getByRole("button", { name: "Next view" }).click();
		await expect(place, "Next moves to the kitchen").toHaveText("Kitchen");
		await page.keyboard.press("ArrowRight");
		await expect(place, "The right arrow moves to the island").toHaveText(
			"Island",
		);
		await page.keyboard.press("ArrowLeft");
		await page.getByRole("button", { name: "Previous view" }).click();
		await expect(place, "Previous wraps back through the views").toHaveText(
			"Family room",
		);
		await page.keyboard.press("Escape");
		await expect(walk, "Escape leaves the walkthrough").toHaveAttribute(
			"aria-pressed",
			"false",
		);
		await expect(place, "Guided view controls hide after leaving").toBeHidden();
	});

	test("selects rooms from labels, tours and toggles labels", async ({
		page,
	}) => {
		// Arrange
		await page.setViewportSize({ width: 1440, height: 900 });
		await openHouse(page);
		await expect(
			page.locator("[data-renderer]"),
			"The scene should start the WebGL renderer before labels are checked",
		).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
		const room = page.getByLabel("Select room");
		const labels = page.getByTestId("room-labels");
		await expect(
			labels.getByRole("button", { name: "Kitchen" }),
			"Room labels duplicate the room select, so they stay out of the tab order",
		).toHaveAttribute("tabindex", "-1", { timeout: 15000 });
		// Act
		await labels.getByRole("button", { name: "Kitchen" }).click();
		// Assert
		await expect(room, "A room label selects that room").toHaveValue("6");
		await page.getByRole("button", { name: "Tour", exact: true }).click();
		await expect(
			page.getByRole("button", { name: "Stop tour" }),
			"The tour can be stopped",
		).toBeVisible();
		await expect(room, "The tour starts in the family room").toHaveValue("5");
		await page.getByRole("button", { name: "Stop tour" }).click();
		const labelToggle = page.getByRole("button", { name: "Labels" });
		await labelToggle.click();
		await expect(labelToggle, "Labels can be hidden").toHaveAttribute(
			"aria-pressed",
			"false",
		);
		await expect(
			labels.getByRole("button"),
			"Hidden labels leave no room buttons over the scene",
		).toHaveCount(0);
		expect(
			(await new AxeBuilder({ page }).analyze()).violations,
			"The desktop 3D house should pass the automated accessibility scan",
		).toEqual([]);
	});

	test("switches to the 2D plan on request and keeps it after reload", async ({
		page,
	}) => {
		// Arrange
		await openHouse(page);
		// Act
		await page.getByRole("button", { name: "2D plan" }).click();
		await page.reload();
		// Assert
		await expect(
			page.locator("[data-renderer]"),
			"The chosen 2D plan should persist for this browser",
		).toHaveAttribute("data-renderer", "plan");
		await page.getByRole("button", { name: "3D view" }).click();
		await expect(
			page.locator("[data-renderer]"),
			"The viewer can return to the 3D scene",
		).not.toHaveAttribute("data-renderer", "plan");
	});

	test("stops rendering while the scene is idle and wakes on a change", async ({
		page,
	}) => {
		// Arrange
		await openHouse(page);
		const stage = page.locator(".stage");
		await expect(
			page.locator("[data-renderer]"),
			"The scene should start the WebGL renderer",
		).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
		const frames = async () => Number(await stage.getAttribute("data-frames"));
		await page.waitForTimeout(3000);
		const settled = await frames();
		// Act
		await page.waitForTimeout(1000);
		const idle = await frames();
		await page.getByRole("button", { name: "Light", exact: true }).click();
		await page.waitForTimeout(500);
		// Assert
		expect(idle, "A settled scene should not keep drawing frames").toBe(
			settled,
		);
		expect(
			await frames(),
			"A control change should draw the scene again",
		).toBeGreaterThan(idle);
	});

	test.describe("with full motion", () => {
		test.use({ reducedMotion: "no-preference" });

		test("stops animating when reduced motion is turned on", async ({
			page,
		}) => {
			// Arrange
			await openHouse(page);
			const stage = page.locator(".stage");
			await expect(
				page.locator("[data-renderer]"),
				"The scene should start the WebGL renderer",
			).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
			await expect(
				page.getByRole("region", { name: "This display" }),
				"The display account block should finish loading before the motion check",
			).toBeVisible();
			// Act
			await page.emulateMedia({ reducedMotion: "reduce" });
			// Assert
			await expectStoppedFan(stage);
		});

		test("uses the display's saved motion preference when the 3D house starts", async ({
			page,
		}) => {
			// Arrange
			await page.goto("/#settings");
			await page
				.locator("summary")
				.filter({ hasText: "Display settings" })
				.click();
			await page.getByLabel("Motion", { exact: true }).selectOption("reduce");
			// Act
			await openHouse(page);
			await page.reload();
			const stage = page.locator(".stage");
			// Assert
			await expect(
				page.locator("[data-renderer]"),
				"Start the 3D renderer with reduced motion",
			).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
			await expectStoppedFan(stage);
		});

		test("keeps animating the running fan", async ({ page }) => {
			// Arrange
			await openHouse(page);
			const stage = page.locator(".stage");
			await expect(
				page.locator("[data-renderer]"),
				"The scene should start the WebGL renderer",
			).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
			await page.waitForTimeout(3000);
			const before = Number(await stage.getAttribute("data-frames"));
			// Act
			await page.waitForTimeout(1000);
			// Assert
			expect(
				Number(await stage.getAttribute("data-frames")),
				"The spinning fan should keep the scene drawing",
			).toBeGreaterThan(before);
		});
	});

	test("never contacts a device or service from simulated house controls", async ({
		page,
	}) => {
		// Arrange
		const trace = await traceHouseRequests(page);

		// Act
		await page.getByLabel("Select room").selectOption({ label: "Kitchen" });
		await pressControls(page, [
			"Light",
			"Close-up",
			"Lower shades",
			"Fan",
			"Open garage",
			"Evening",
			"Day",
			"All lights off",
			"Raise temperature",
			"Lower temperature",
		]);
		await page.getByLabel("Brightness").fill("30");

		// Assert
		expectNoServiceRequests(trace);
	});

	test("never contacts a service during navigation, the tour, or the 2D fallback", async ({
		page,
	}) => {
		// Two WebGL initializations can take longer on a hosted software renderer.
		test.setTimeout(60000);
		// Arrange
		const trace = await traceHouseRequests(page);

		// Act
		await pressControls(page, [
			"Overview",
			"Top view",
			"Rotate left",
			"Rotate right",
			"Zoom in",
			"Zoom out",
			"Labels",
			"Labels",
			"Walk",
			"Next view",
			"Previous view",
		]);
		await page.keyboard.press("Escape");
		await pressControls(page, [
			"Tour",
			"Stop tour",
			"2D plan",
			"Light",
			"3D view",
		]);

		// Assert
		await expect(
			page.locator("[data-renderer]"),
			"The WebGL scene should return after the 2D plan",
		).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
		expectNoServiceRequests(trace);
	});

	test("keeps touch targets usable on a Pi kiosk", async ({ page }) => {
		// Arrange
		await page.setViewportSize({ width: 1024, height: 600 });
		// Act
		await openHouse(page);
		await expect(
			page.locator("[data-renderer]"),
			"The kiosk should render the 3D scene with its room labels",
		).toHaveAttribute("data-renderer", "webgl", { timeout: 15000 });
		// Assert
		const controls = page.locator(
			"homeos-house button:visible, homeos-house select:visible",
		);
		const sizes = await controls.evaluateAll((elements) =>
			elements.map((element) => {
				const box = element.getBoundingClientRect();
				return Math.min(box.width, box.height);
			}),
		);
		expect(sizes.length, "The kiosk view should show controls").toBeGreaterThan(
			5,
		);
		expect(
			Math.min(...sizes),
			"Every 3D house control should be at least 44 CSS pixels",
		).toBeGreaterThanOrEqual(44);
	});
});

test("falls back to a 2D plan without WebGL", async ({ page }) => {
	// Arrange
	await page.addInitScript(() => {
		const original = HTMLCanvasElement.prototype.getContext;
		HTMLCanvasElement.prototype.getContext = function (
			this: HTMLCanvasElement,
			kind: string,
			...rest: unknown[]
		) {
			if (kind.startsWith("webgl")) return null;
			return Reflect.apply(original, this, [kind, ...rest]);
		} as typeof original;
	});
	await page.setViewportSize({ width: 393, height: 852 });
	// Act
	await openHouse(page);
	// Assert
	await expect(
		page.locator("[data-renderer]"),
		"Without WebGL the view should use the 2D plan",
	).toHaveAttribute("data-renderer", "plan");
	await expect(
		page.getByText("3D is unavailable on this screen"),
		"The fallback should explain why the plan is shown",
	).toBeVisible();
	await page.getByRole("button", { name: "Light", exact: true }).click();
	await expect(
		page.getByTestId("lit-count"),
		"Controls keep working on the 2D plan",
	).toHaveText("1 of 19 lights on");
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
		"The plan should fit a phone without horizontal scrolling",
	).toBe(true);
	expect(
		(await new AxeBuilder({ page }).analyze()).violations,
		"The 2D plan should pass the automated accessibility scan",
	).toEqual([]);
});

for (const theme of ["dark", "light"] as const) {
	test(`keeps room names readable on the ${theme} 2D plan`, async ({
		page,
	}) => {
		// Arrange
		await page.addInitScript((value) => {
			localStorage.setItem("homeos.preview.house.plan.v1", "true");
			localStorage.setItem("homeos.preview.theme.v1", value);
		}, theme);
		await page.setViewportSize({ width: 393, height: 852 });
		await openHouse(page);
		// Act
		await page.getByRole("button", { name: "Evening" }).click();
		await page.getByLabel("Select room").selectOption({ label: "Primary" });
		await page.getByLabel("Brightness").fill("40");
		// Assert
		const readings = await page
			.locator(".plan g:has(text)")
			.evaluateAll((groups) => {
				const channels = (color: string) =>
					(color.match(/[\d.]+/g) ?? []).map(Number);
				const luminance = ([red = 0, green = 0, blue = 0]: number[]) => {
					const linear = (value: number) => {
						const scaled = value / 255;
						return scaled <= 0.03928
							? scaled / 12.92
							: ((scaled + 0.055) / 1.055) ** 2.4;
					};
					return (
						0.2126 * linear(red) +
						0.7152 * linear(green) +
						0.0722 * linear(blue)
					);
				};
				const plan = document.querySelector(".plan");
				const backdrop = channels(
					plan ? getComputedStyle(plan).backgroundColor : "",
				);
				return groups.map((group) => {
					const shape = group.querySelector("rect") as SVGRectElement;
					const label = group.querySelector("text") as SVGTextElement;
					const shapeStyle = getComputedStyle(shape);
					const alpha = Number(shapeStyle.fillOpacity);
					const fill = channels(shapeStyle.fill).map(
						(value, index) =>
							value * alpha + (backdrop[index] ?? 0) * (1 - alpha),
					);
					const ink = luminance(channels(getComputedStyle(label).fill));
					const paper = luminance(fill);
					const scale = label.getScreenCTM()?.a ?? 1;
					return {
						contrast:
							(Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05),
						pixels: Number.parseFloat(getComputedStyle(label).fontSize) * scale,
					};
				});
			});
		expect(
			readings.length,
			"The plan should label the larger rooms",
		).toBeGreaterThan(5);
		expect(
			Math.min(...readings.map((reading) => reading.contrast)),
			"Every room name, lit or not, needs at least 4.5:1 contrast",
		).toBeGreaterThanOrEqual(4.5);
		expect(
			Math.min(...readings.map((reading) => reading.pixels)),
			"Room names should render at least 12 CSS pixels tall on a phone",
		).toBeGreaterThanOrEqual(12);
	});
}

for (const [width, height] of [
	[1600, 1000],
	[1280, 800],
	[430, 932],
] as const) {
	test(`keeps 2D plan labels apart and inside the plan at ${width}x${height}`, async ({
		page,
	}) => {
		// Arrange
		await page.addInitScript(() => {
			localStorage.setItem("homeos.preview.house.plan.v1", "true");
		});
		await page.setViewportSize({ width, height });
		// Act
		await openHouse(page);
		await expect(
			page.locator(".plan text").first(),
			"The plan should label its rooms",
		).toBeVisible();
		// Assert
		const problems = await page.locator(".plan svg").evaluate((plan) => {
			const rooms = [...plan.querySelectorAll("rect")].map((room) =>
				room.getBoundingClientRect(),
			);
			const edge = {
				left: Math.min(...rooms.map((room) => room.left)),
				right: Math.max(...rooms.map((room) => room.right)),
			};
			const labels = [...plan.querySelectorAll("text")].map((label) => ({
				name: label.textContent?.trim(),
				box: label.getBoundingClientRect(),
			}));
			const spilling = [...plan.querySelectorAll("g:has(text)")]
				.filter((group) => {
					const room = group.querySelector("rect")?.getBoundingClientRect();
					const box = group.querySelector("text")?.getBoundingClientRect();
					return (
						room && box && (box.left < room.left || box.right > room.right)
					);
				})
				.map((group) => `${group.textContent?.trim()} is wider than its room`);
			const collisions = labels.flatMap(({ name, box }, index) => {
				const clipped =
					box.left < edge.left || box.right > edge.right
						? [`${name} is cut off`]
						: [];
				const overlapping = labels
					.slice(index + 1)
					.filter(
						({ box: other }) =>
							box.left < other.right &&
							other.left < box.right &&
							box.top < other.bottom &&
							other.top < box.bottom,
					)
					.map((other) => `${name} overlaps ${other.name}`);
				return [...clipped, ...overlapping];
			});
			return [...spilling, ...collisions];
		});
		expect(problems, "Every room name should be readable").toEqual([]);
	});
}

import { readFile } from "node:fs/promises";
import { expect, test } from "./fixtures";

test("the demo camera wall opens a live preview and releases it on close", async ({
	page,
}) => {
	// Arrange
	await page.goto("/");
	const navigation = page.getByRole("navigation", { name: "Dashboard" });

	// Act
	await navigation.getByRole("link", { name: "Cameras" }).click();
	await page.getByRole("button", { name: "Open Demo entrance" }).click();

	// Assert
	const viewer = page.getByRole("dialog", { name: "Demo entrance" });
	await expect(
		viewer.getByRole("button", { name: "Close" }),
		"Opening the named dialog should focus its first control",
	).toBeFocused();
	await expect(
		viewer.getByRole("status"),
		"The camera should report playback only after the clip starts",
	).toHaveText("Live simulation");
	await expect
		.poll(
			() =>
				viewer
					.locator("video")
					.evaluate((video: HTMLVideoElement) => video.paused),
			{ message: "The selected preview should actually play" },
		)
		.toBe(false);
	await page.keyboard.press("Escape");
	await expect(viewer, "Escape should close the viewer").toBeHidden();
	await expect(
		page.locator("video"),
		"Closing should release the video element",
	).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Open Demo entrance" }),
		"Closing should return focus to the camera tile",
	).toBeFocused();
});

test("a failed stream falls back to a snapshot and can be retried", async ({
	page,
}) => {
	// Arrange
	await page.route("**/camera-demo/entrance.webm", (route) => route.abort());
	await page.goto("/#cameras");

	// Act
	await page.getByRole("button", { name: "Open Demo entrance" }).click();

	// Assert
	const viewer = page.getByRole("dialog", { name: "Demo entrance" });
	await expect(
		viewer.getByRole("button", { name: "Close" }),
		"Opening the named dialog should focus its first control",
	).toBeFocused();
	await expect(
		viewer.getByRole("status"),
		"A failed request should explain the snapshot fallback",
	).toHaveText("Live preview unavailable. Showing the last snapshot.");
	await expect(
		viewer.getByRole("img", { name: "Demo entrance snapshot" }),
		"The last snapshot should be readable after a stream error",
	).toBeVisible();
	await expect(
		viewer.locator("video"),
		"A snapshot should not keep a video player attached",
	).toHaveCount(0);
	await page.unroute("**/camera-demo/entrance.webm");
	await viewer.getByRole("button", { name: "Retry live preview" }).click();
	await expect(
		viewer.getByRole("status"),
		"The camera should report playback only after the clip starts",
	).toHaveText("Live simulation");
});

test("a stalled preview stops waiting and displays a snapshot", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	await page.route("**/camera-demo/entrance.webm", () => {});
	await page.goto("/#cameras");
	await page.getByRole("button", { name: "Open Demo entrance" }).click();
	const viewer = page.getByRole("dialog", { name: "Demo entrance" });
	await expect(
		viewer.getByRole("status"),
		"The viewer should show a connecting state while media is pending",
	).toHaveText("Connecting to live preview…");

	// Act
	await page.clock.fastForward(6100);

	// Assert
	await expect(
		viewer.getByRole("img", { name: "Demo entrance snapshot" }),
		"A stream that never starts should fall back to its snapshot",
	).toBeVisible();
});

test("navigating away releases the playing media", async ({ page }) => {
	// Arrange
	await page.goto("/#cameras");
	await page.getByRole("button", { name: "Open Demo entrance" }).click();
	const viewer = page.getByRole("dialog", { name: "Demo entrance" });
	await expect(
		viewer.getByRole("status"),
		"The stream needs to be playing before navigation",
	).toHaveText("Live simulation");
	const video = await viewer.locator("video").elementHandle();

	// Act
	await page.evaluate(() => {
		window.location.hash = "overview";
	});

	// Assert
	await expect(
		page.locator("video"),
		"Leaving the route should remove the camera player",
	).toHaveCount(0);
	expect(
		await video?.evaluate((element) => ({
			paused: (element as HTMLVideoElement).paused,
			source: element.getAttribute("src"),
		})),
		"The old video should be paused and detached from its source",
	).toEqual({ paused: true, source: null });
});

test("a snapshot-only camera never starts a stream", async ({ page }) => {
	// Arrange
	const requestedVideo: string[] = [];
	page.on("request", (request) => {
		if (request.url().endsWith(".webm")) requestedVideo.push(request.url());
	});
	await page.goto("/#cameras");

	// Act
	await page.getByRole("button", { name: "Open Demo courtyard" }).click();

	// Assert
	const viewer = page.getByRole("dialog", { name: "Demo courtyard" });
	await expect(
		viewer.getByRole("status"),
		"The viewer should label snapshot-only feeds",
	).toHaveText("Snapshot only");
	await expect(
		viewer.locator("video"),
		"A snapshot should not keep a video player attached",
	).toHaveCount(0);
	expect(requestedVideo, "Snapshot-only fixtures do not fetch media").toEqual(
		[],
	);
});

test("the camera prototype stays out of non-development profiles", async ({
	page,
}) => {
	// Arrange
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({ json: { profile: "Local", calendar: true, owners: [] } }),
	);

	// Act
	await page.goto("/#cameras");

	// Assert
	await expect(
		page.getByRole("link", { name: "Cameras" }),
		"The synthetic route should be hidden from local installations",
	).toHaveCount(0);
	await expect(
		page.getByRole("heading", { name: "Cameras" }),
		"A direct URL must not expose the synthetic viewer in Local",
	).toHaveCount(0);
});

test("the paired camera wall offers a snapshot when the relay cannot start", async ({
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
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({
			json: [{ key: "a".repeat(64), name: "Sample front entry", live: true }],
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/stream", (route) =>
		route.fulfill({
			status: route.request().method() === "DELETE" ? 204 : 502,
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) =>
		route.fulfill({
			path: "src/features/cameras/demo/entrance.png",
			contentType: "image/png",
		}),
	);
	await page.goto("/#cameras");

	// Act
	await page.getByRole("button", { name: "Watch live" }).click();

	// Assert
	await expect(
		page.getByRole("status").filter({ hasText: "Showing a snapshot" }),
		"The camera wall should say when it is displaying a still",
	).toBeVisible();
	await expect(
		page.getByRole("img", { name: "Sample front entry snapshot" }),
		"The authenticated still should replace the video",
	).toBeVisible();
	await page.getByRole("button", { name: "Close camera" }).click();
	await expect(
		page.getByRole("img", { name: "Sample front entry snapshot" }),
		"Closing should release and hide the still",
	).toHaveCount(0);
});

test("returning to Cameras waits for the previous route to release its relay", async ({
	page,
}) => {
	// Arrange
	let releaseRequest: () => void = () => undefined;
	let releaseClose: () => void = () => undefined;
	const oldRequest = new Promise<void>((resolve) => {
		releaseRequest = resolve;
	});
	const oldClose = new Promise<void>((resolve) => {
		releaseClose = resolve;
	});
	let opens = 0;
	let closes = 0;
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.addInitScript(() =>
		sessionStorage.setItem(
			"homeos.cameraPilot.proof",
			"abcdef0123456789".repeat(3),
		),
	);
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({
			json: [{ key: "a".repeat(64), name: "Sample front entry", live: true }],
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/stream", async (route) => {
		if (route.request().method() === "POST") {
			opens += 1;
			if (opens === 1) await oldRequest;
			await route
				.fulfill({ status: opens === 2 ? 409 : 502 })
				.catch(() => undefined);
		} else {
			closes += 1;
			if (closes === 1) await oldClose;
			await route.fulfill({ status: 204 });
		}
	});
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) =>
		route.fulfill({ status: 502 }),
	);
	await page.goto("/#cameras");
	await page.getByRole("button", { name: "Watch live" }).click();
	await expect
		.poll(() => opens, { message: "The initial relay should open" })
		.toBe(1);

	// Act
	await page.evaluate(() => {
		location.hash = "#devices";
	});
	await expect
		.poll(() => closes, { message: "Leaving Cameras should request release" })
		.toBe(1);
	releaseRequest();
	await page.evaluate(() => {
		location.hash = "#cameras";
	});
	await page.getByRole("button", { name: "Watch live" }).click();

	// Assert
	try {
		await page.waitForFunction(() =>
			document
				.querySelector("article [role=status]")
				?.textContent?.includes("Connecting"),
		);
		await new Promise<void>((resolve) => setTimeout(resolve, 200));
		expect(opens, "The new viewer must wait for the delayed release").toBe(1);
	} finally {
		releaseClose();
	}
	await expect
		.poll(() => opens, {
			message:
				"The new stream retries while the departed relay releases its slot",
		})
		.toBe(3);
});

test("closing one approved camera keeps the neighboring tile open", async ({
	page,
}) => {
	// Arrange
	const first = "a".repeat(64);
	const second = "b".repeat(64);
	const closed: string[] = [];
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.addInitScript(() =>
		sessionStorage.setItem(
			"homeos.cameraPilot.proof",
			"abcdef0123456789".repeat(3),
		),
	);
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({
			json: [
				{ key: first, name: "Entry", live: false },
				{ key: second, name: "Yard", live: false },
			],
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/stream", (route) => {
		if (route.request().method() === "DELETE")
			closed.push(new URL(route.request().url()).pathname);
		return route.fulfill({ status: 204 });
	});
	await page.route("**/api/v1/camera-pilot/cameras/*/images", (route) =>
		route.fulfill({ status: 502 }),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) =>
		route.fulfill({
			path: "src/features/cameras/demo/entrance.png",
			contentType: "image/png",
		}),
	);
	await page.goto("/#cameras");
	const entry = page.getByRole("article", { name: "Entry" });
	const yard = page.getByRole("article", { name: "Yard" });
	await entry.getByRole("button", { name: "Watch image stream" }).click();
	await yard.getByRole("button", { name: "Watch image stream" }).click();
	await expect(
		entry.getByRole("img", { name: "Entry snapshot" }),
		"The first tile loads independently",
	).toBeVisible();
	await expect(
		yard.getByRole("img", { name: "Yard snapshot" }),
		"The second tile loads independently",
	).toBeVisible();
	closed.length = 0;

	// Act
	await entry.getByRole("button", { name: "Close camera" }).click();

	// Assert
	await expect(
		entry.getByRole("img", { name: "Entry snapshot" }),
		"The closed tile releases its snapshot",
	).toHaveCount(0);
	await expect(
		yard.getByRole("img", { name: "Yard snapshot" }),
		"The neighboring tile remains open",
	).toBeVisible();
	await expect
		.poll(() => closed, { message: "Only the selected relay should close" })
		.toEqual([`/api/v1/camera-pilot/cameras/${first}/stream`]);
});

async function prepareVideoWall(page: import("@playwright/test").Page) {
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.addInitScript(() =>
		sessionStorage.setItem(
			"homeos.cameraPilot.proof",
			"abcdef0123456789".repeat(3),
		),
	);
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({
			json: [
				{ key: "a".repeat(64), name: "Entry", live: true },
				{ key: "b".repeat(64), name: "Yard", live: true },
			],
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/stream", (route) =>
		route.fulfill({
			json: { playlist: "/api/v1/camera-pilot/media/sample/index.m3u8" },
		}),
	);
}

test("a stalled HLS tile switches to a snapshot only after playback stops advancing", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	await prepareVideoWall(page);
	await page.route("**/camera-player/hls.light.min.js", (route) =>
		route.fulfill({
			contentType: "text/javascript",
			body: `window.Hls = class {
				static isSupported() { return true; }
				static Events = { ERROR: "error" };
				on() {}
				loadSource() {}
				attachMedia(video) {
					video.play = async () => video.dispatchEvent(new Event("playing"));
				}
				destroy() {}
			};`,
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) =>
		route.fulfill({
			path: "src/features/cameras/demo/entrance.png",
			contentType: "image/png",
		}),
	);
	await page.goto("/#cameras");
	const entry = page.getByRole("article", { name: "Entry" });
	await entry.getByRole("button", { name: "Watch live" }).click();
	const live = entry.getByText("Live video", { exact: true });
	await expect(live, "The HLS player starts before the stall").toBeVisible();

	// Act
	await page.clock.fastForward(20_000);
	await entry.locator("video").evaluate((video: HTMLVideoElement) => {
		video.currentTime = 20;
		video.dispatchEvent(new Event("timeupdate"));
	});
	await page.clock.fastForward(12_000);
	await expect(
		entry.getByText("Waiting for video…", { exact: true }),
		"A frozen playback clock loses its live label before fallback",
	).toBeVisible();
	await entry.locator("video").dispatchEvent("timeupdate");
	await page.clock.fastForward(19_000);

	// Assert
	await expect(
		entry.getByText("Showing a snapshot"),
		"Repeated events with a frozen playback clock must stop reporting live",
	).toBeVisible();
	await expect(
		entry.getByRole("img", { name: "Entry snapshot" }),
		"A labeled still replaces the frozen video",
	).toBeVisible();
	await entry.getByRole("button", { name: "Retry live" }).press("Enter");
	await expect(live, "Keyboard retry starts a fresh player").toBeVisible();
	await entry.getByRole("button", { name: "Close camera" }).click();
	await page.clock.fastForward(31_000);
	await expect(
		entry.getByText("Ready", { exact: true }),
		"Closing disarms the playback deadline",
	).toBeVisible();
});

for (const { width, height } of [
	{ width: 2560, height: 1305 },
	{ width: 390, height: 844 },
]) {
	test(`camera wall fills the available width at ${width}px`, async ({
		page,
	}) => {
		// Arrange
		await page.setViewportSize({ width, height });
		await prepareVideoWall(page);
		const feeds = page.getByRole("region", { name: "Camera feeds" });

		// Act
		await page.goto("/#cameras");

		// Assert
		await expect(feeds, "The paired camera wall loads").toBeVisible();
		const layout = await feeds.evaluate((grid) => {
			const content = document.getElementById("main");
			const main = grid.closest("main");
			if (!content || !main) throw new Error("Missing camera page container");
			const shell = getComputedStyle(content);
			const dashboard = getComputedStyle(main);
			const padding = (style: CSSStyleDeclaration) =>
				parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
			const columns = getComputedStyle(grid).gridTemplateColumns.split(" ");
			return {
				available: content.clientWidth - padding(shell) - padding(dashboard),
				wall: grid.getBoundingClientRect().width,
				columns: columns.length,
				overflow:
					document.documentElement.scrollWidth >
					document.documentElement.clientWidth,
			};
		});
		expect(
			layout.wall,
			"Feeds fill the space inside the page gutters",
		).toBeCloseTo(layout.available, 0);
		expect(layout.columns, "Only the phone stacks the two cameras").toBe(
			width === 390 ? 1 : 2,
		);
		expect(layout.overflow, "The wall fits without horizontal scrolling").toBe(
			false,
		);
	});
}

test("camera tile order and width persist without releasing the open tile", async ({
	page,
}) => {
	// Arrange
	await prepareVideoWall(page);
	await page.route("**/camera-player/hls.light.min.js", (route) =>
		route.fulfill({
			contentType: "text/javascript",
			body: `window.Hls = class {
				static isSupported() { return true; }
				static Events = { ERROR: "error" };
				on() {}
				loadSource() {}
				attachMedia(player) {
					player.loop = true;
					player.src = "/camera-demo/entrance.webm";
				}
				destroy() {}
			};`,
		}),
	);
	await page.goto("/#cameras");
	const feeds = page.getByRole("region", { name: "Camera feeds" });
	const yard = feeds.getByRole("article", { name: "Yard" });
	const players = feeds.locator("video");
	await expect(
		feeds.getByRole("button", { name: "Watch live" }),
		"Both approved cameras offer playback",
	).toHaveCount(2);
	for (const open of await feeds
		.getByRole("button", { name: "Watch live" })
		.all()) {
		await open.click();
	}
	await expect
		.poll(
			() =>
				players.evaluateAll(
					(videos) =>
						videos.filter((video) => !(video as HTMLVideoElement).paused)
							.length,
				),
			{ message: "Both clips start before rearranging" },
		)
		.toBe(2);

	// Act
	await page.getByRole("button", { name: "Arrange cameras" }).click();
	await page.getByRole("button", { name: "Move Yard earlier" }).press("Enter");
	await expect(
		page.getByRole("button", { name: "Move Yard later" }),
		"Focus moves to the enabled control for the same tile",
	).toBeFocused();
	await expect(
		page.getByText("Yard moved to position 1 of 2."),
		"The new tile position is announced",
	).toBeVisible();
	await page.getByLabel("Yard tile width").selectOption("wide");

	// Assert
	await expect(
		feeds.getByRole("article").first(),
		"Keyboard movement puts the yard first",
	).toHaveAccessibleName("Yard");

	const clocks = await players.evaluateAll((videos) =>
		videos.map((video) => (video as HTMLVideoElement).currentTime),
	);
	await expect
		.poll(
			() =>
				players.evaluateAll(
					(videos, previous) =>
						videos.every((node, index) => {
							const video = node as HTMLVideoElement;
							return (
								!video.paused &&
								Math.abs(
									video.currentTime - (previous[index] ?? video.currentTime),
								) > 0.05
							);
						}),
					clocks,
				),
			{
				message:
					"Both active videos continue advancing after the move and resize",
			},
		)
		.toBe(true);
	const wide = await yard.boundingBox();
	const compact = await feeds
		.getByRole("article", { name: "Entry" })
		.boundingBox();
	expect(
		wide?.width ?? 0,
		"Full width occupies more space than compact",
	).toBeGreaterThan(compact?.width ?? 0);
	await page.reload();
	await expect(
		feeds.getByRole("article").first(),
		"Tile order survives reload",
	).toHaveAccessibleName("Yard");
	await page.getByRole("button", { name: "Arrange cameras" }).click();
	await expect(
		page.getByLabel("Yard tile width"),
		"Tile width survives reload",
	).toHaveValue("wide");
	const entryTile = feeds
		.locator(".layout-tile")
		.filter({ has: page.getByRole("article", { name: "Entry" }) });
	const yardTile = feeds
		.locator(".layout-tile")
		.filter({ has: page.getByRole("article", { name: "Yard" }) });
	await entryTile.locator(".drag-handle").dragTo(yardTile);
	await expect(
		feeds.getByRole("article").first(),
		"Dragging changes the tile order",
	).toHaveAccessibleName("Entry");
	await page.getByRole("button", { name: "Reset camera layout" }).click();
	await expect(
		feeds.getByRole("article").first(),
		"Reset restores the original tile order",
	).toHaveAccessibleName("Entry");
	await expect(
		page.getByLabel("Yard tile width"),
		"Reset restores compact sizing",
	).toHaveValue("compact");
});

test("paired camera tiles show thumbnails that refresh automatically", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	await page.addInitScript(() =>
		sessionStorage.setItem(
			"homeos.cameraPilot.proof",
			"abcdef0123456789".repeat(3),
		),
	);
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({
			json: [
				{ key: "a".repeat(64), name: "Entry", live: true },
				{ key: "b".repeat(64), name: "Yard", live: false },
			],
		}),
	);
	const reads: string[] = [];
	const proofs: string[] = [];
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) => {
		reads.push(new URL(route.request().url()).pathname);
		proofs.push(route.request().headers()["x-homeos-camera-proof"] ?? "");
		return route.fulfill({
			path: "src/features/cameras/demo/entrance.png",
			contentType: "image/png",
		});
	});
	await page.goto("/#cameras");
	const entry = page.getByRole("img", { name: "Entry preview" });
	const yard = page.getByRole("img", { name: "Yard preview" });
	await expect(
		entry,
		"The live-capable camera has an idle preview",
	).toBeVisible();
	await expect(yard, "The image camera has an idle preview").toBeVisible();
	const source = await entry.getAttribute("src");

	// Act
	await page.clock.fastForward(15_000);

	// Assert
	await expect
		.poll(() => new Set(reads).size, {
			message: "Both snapshot routes are served",
		})
		.toBe(2);
	await expect
		.poll(() => reads.length, {
			message: "Both cameras refresh after 15 seconds",
		})
		.toBe(4);
	await expect(
		entry,
		"The entry preview uses the latest frame",
	).not.toHaveAttribute("src", source ?? "");
	expect(proofs, "Each preview request presents the current tab proof").toEqual(
		Array(4).fill("abcdef0123456789".repeat(3)),
	);
	await page.getByRole("link", { name: "Devices", exact: true }).click();
	await expect(
		entry,
		"The camera wall closes before time moves on",
	).toBeHidden();
	await page.clock.fastForward(30_000);
	// A request the clock triggered needs real time to reach the route.
	await new Promise((done) => setTimeout(done, 500));
	expect(reads.length, "Leaving the camera wall stops polling").toBe(4);
});

async function prepareImageCamera(
	page: import("@playwright/test").Page,
	stall: boolean,
) {
	const png = await readFile("src/features/cameras/demo/entrance.png");
	const header = Buffer.alloc(5);
	header[0] = 2;
	header.writeUInt32BE(png.length, 1);
	const bytes = [...header, ...png];
	await page.addInitScript(
		({ frame, stall }) => {
			sessionStorage.setItem(
				"homeos.cameraPilot.proof",
				"abcdef0123456789".repeat(3),
			);
			const fetchNormally = window.fetch;
			window.fetch = (input, init) => {
				if (typeof input !== "string" || !input.endsWith("/images"))
					return fetchNormally(input, init);
				const source = new ReadableStream<Uint8Array>({
					start(controller) {
						controller.enqueue(Uint8Array.from(frame.slice(0, 3)));
						controller.enqueue(Uint8Array.from(frame.slice(3)));
						const next = stall
							? setTimeout(
									() => controller.enqueue(Uint8Array.from(frame)),
									20_000,
								)
							: setInterval(
									() => controller.enqueue(Uint8Array.from(frame)),
									300,
								);
						init?.signal?.addEventListener(
							"abort",
							() => {
								clearInterval(next);
								controller.close();
							},
							{ once: true },
						);
					},
				});
				return Promise.resolve(
					new Response(source, {
						headers: { "Content-Type": "application/octet-stream" },
					}),
				);
			};
		},
		{ frame: bytes, stall },
	);
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({
			json: [{ key: "a".repeat(64), name: "Entry", live: false }],
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) =>
		route.fulfill({
			body: png,
			contentType: "image/png",
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/stream", (route) =>
		route.fulfill({ status: 204 }),
	);
	await page.goto("/#cameras");
}

test("a frozen image stream falls back after the last frame and supports retry", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	await prepareImageCamera(page, true);
	await page.getByRole("button", { name: "Watch image stream" }).click();
	const image = page.getByRole("img", { name: "Entry live image" });
	await expect(image, "The camera starts with a live frame").toBeVisible();
	const first = await image.getAttribute("src");

	// Act
	await page.clock.fastForward(21_000);
	await expect(
		image,
		"The second frame renews the deadline",
	).not.toHaveAttribute("src", first ?? "");
	await page.clock.fastForward(12_000);
	await expect(
		image,
		"A recent frame survives the original deadline",
	).toBeVisible();
	await page.clock.fastForward(20_000);

	// Assert
	await expect(
		page.getByText("Showing a snapshot"),
		"A stalled feed switches to a labeled still",
	).toBeVisible();
	await expect(image, "The frozen frame loses its live label").toHaveCount(0);
	await page.getByRole("button", { name: "Retry live" }).click();
	await expect(image, "Retry starts a fresh stream").toBeVisible();

	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) =>
		route.fulfill({ status: 503 }),
	);
	await page.clock.fastForward(21_000);
	await page.clock.fastForward(31_000);
	await expect(
		page.getByText("Camera feed and snapshot are unavailable."),
		"A failed fallback reports both failures",
	).toBeVisible();
	await expect(
		page.getByRole("img", { name: "Entry snapshot" }),
		"The frozen frame cannot stand in for a failed snapshot",
	).toHaveCount(0);
	await page.getByRole("button", { name: "Retry live" }).click();
	await expect(image, "The feed is retryable without a snapshot").toBeVisible();
});

test("an expired pairing removes the frozen frame and directs the viewer to pair again", async ({
	page,
}) => {
	// Arrange
	await page.clock.install();
	await prepareImageCamera(page, true);
	await page.getByRole("button", { name: "Watch image stream" }).click();
	await expect(
		page.getByRole("img", { name: "Entry live image" }),
		"The camera starts paired",
	).toBeVisible();
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) =>
		route.fulfill({ status: 401 }),
	);

	// Act
	await page.clock.fastForward(21_000);
	await page.clock.fastForward(31_000);

	// Assert
	await expect(
		page.getByRole("status").filter({ hasText: "Pair this browser again" }),
		"The viewer explains how to restore access",
	).toBeVisible();
	await expect(
		page.getByRole("article", { name: "Entry" }).getByRole("img"),
		"Expired access clears the last frame",
	).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Retry live" }),
		"Retry requires pairing first",
	).toHaveCount(0);
});

test("the paired wall plays successive frames from an image camera", async ({
	page,
}) => {
	// Arrange
	await prepareImageCamera(page, false);

	// Act
	await page.getByRole("button", { name: "Watch image stream" }).click();

	// Assert
	await expect(
		page.getByText("Live images", { exact: true }),
		"The tile labels continuous images",
	).toBeVisible();
	const image = page.getByRole("img", { name: "Entry live image" });
	await expect(
		image,
		"The first binary frame appears as an image",
	).toBeVisible();
	const first = await image.getAttribute("src");
	await expect(
		image,
		"A later frame replaces the first image",
	).not.toHaveAttribute("src", first ?? "");
	await page.getByRole("button", { name: "Close camera" }).click();
	await expect(image, "Closing stops continuous images").toHaveCount(0);
	await expect(
		page.getByRole("img", { name: "Entry preview" }),
		"Closing returns to the idle thumbnail",
	).toBeVisible();
});

test("opening a third camera closes the oldest stream before starting it", async ({
	page,
}) => {
	// Arrange
	const proof = "abcdef0123456789".repeat(3);
	const first = "a".repeat(64);
	const second = "b".repeat(64);
	const third = "c".repeat(64);
	const actions: string[] = [];
	let thirdStarts = 0;
	await page.addInitScript(
		(token) => sessionStorage.setItem("homeos.cameraPilot.proof", token),
		proof,
	);
	await page.route("**/api/v1/capabilities", (route) =>
		route.fulfill({
			json: { profile: "Local", calendar: true, cameraPilot: true },
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({
			json: [
				{ key: first, name: "Entry", live: true },
				{ key: second, name: "Yard", live: true },
				{ key: third, name: "Driveway", live: true },
			],
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) =>
		route.fulfill({
			path: "src/features/cameras/demo/entrance.png",
			contentType: "image/png",
		}),
	);
	await page.route("**/camera-player/hls.light.min.js", (route) =>
		route.fulfill({
			contentType: "text/javascript",
			body: "window.Hls = class { static isSupported(){return true;} static Events={ERROR:'error'}; on(){} loadSource(){} attachMedia(v){v.loop=true;v.src='/camera-demo/entrance.webm';} destroy(){} };",
		}),
	);
	let allowClose: () => void = () => undefined;
	const holdClose = new Promise<void>((resolve) => {
		allowClose = resolve;
	});
	await page.route("**/api/v1/camera-pilot/cameras/*/stream", async (route) => {
		const key = new URL(route.request().url()).pathname.split("/").at(-2);
		if (route.request().method() === "DELETE") {
			actions.push("close:" + key);
			if (key === first) await holdClose;
			await route.fulfill({ status: 204 }).catch(() => undefined);
			return;
		}
		actions.push("start:" + key);
		if (key === third && ++thirdStarts === 1) {
			await route.fulfill({ status: 409 });
			return;
		}
		await route.fulfill({
			json: { playlist: "/api/v1/camera-pilot/media/fake/index.m3u8" },
		});
	});
	await page.goto("/#cameras");
	const tile = (name: string) =>
		page.getByRole("article", { name, exact: true });
	await tile("Entry").getByRole("button", { name: "Watch live" }).click();
	await expect
		.poll(() => actions.length, { message: "The entry starts first" })
		.toBe(1);
	await tile("Yard").getByRole("button", { name: "Watch live" }).click();
	await expect
		.poll(() => actions.length, { message: "The yard starts second" })
		.toBe(2);

	await expect(
		tile("Entry").getByText("Live video", { exact: true }),
		"The first video is playing before replacement",
	).toBeVisible();
	await expect(
		tile("Yard").getByText("Live video", { exact: true }),
		"The second video is playing before replacement",
	).toBeVisible();

	// Act
	await tile("Driveway").getByRole("button", { name: "Watch live" }).click();

	// Assert
	try {
		await expect
			.poll(() => actions.at(-1), {
				message: "HomeOS closes the oldest stream first",
			})
			.toBe("close:" + first);
		expect(
			actions,
			"The new request waits until the old relay has closed",
		).toEqual(["start:" + first, "start:" + second, "close:" + first]);
		await expect(
			tile("Entry").getByRole("img", { name: "Entry preview" }),
			"The replaced stream returns to a thumbnail",
		).toBeVisible();
		await expect(
			tile("Yard").getByRole("button", { name: "Close camera" }),
			"The newer stream stays selected",
		).toBeVisible();
	} finally {
		allowClose();
	}
	await expect
		.poll(() => thirdStarts, {
			message:
				"The new request can retry while the old negotiation releases its slot",
		})
		.toBe(2);
	await expect(
		tile("Driveway").getByText("Live video", { exact: true }),
		"The replacement video plays",
	).toBeVisible();
	await expect(
		tile("Yard").getByText("Live video", { exact: true }),
		"The surviving video stays live during the handoff",
	).toBeVisible();
});

/** A paired Local wall with one live camera; returns the snapshot requests it makes. */
async function pairedWall(page: import("@playwright/test").Page) {
	const snapshots: string[] = [];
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
	await page.route("**/api/v1/camera-pilot/cameras", (route) =>
		route.fulfill({
			json: [{ key: "a".repeat(64), name: "Sample front entry", live: true }],
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/snapshot", (route) => {
		snapshots.push(route.request().url());
		return route.fulfill({
			path: "src/features/cameras/demo/entrance.png",
			contentType: "image/png",
		});
	});
	return snapshots;
}

test("idle camera pictures refresh every five seconds", async ({ page }) => {
	// Arrange
	await page.clock.install();
	const snapshots = await pairedWall(page);
	await page.goto("/#cameras");
	await expect(
		page.getByRole("img", { name: "Sample front entry preview" }),
		"The first picture loads",
	).toBeVisible();

	// Act
	await page.clock.fastForward(5_500);

	// Assert
	await expect
		.poll(() => snapshots.length, { message: "A newer picture is requested" })
		.toBe(2);
});

test("live video asks the player for low delay", async ({ page }) => {
	// Arrange
	await pairedWall(page);
	await page.route("**/camera-player/hls.light.min.js", (route) =>
		route.fulfill({
			contentType: "text/javascript",
			body: `window.Hls = class {
				static Events = { ERROR: "error" };
				static isSupported() { return true; }
				constructor(config) { window.playerConfig = config; }
				on() {} loadSource() {} attachMedia() {} destroy() {}
			};`,
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/stream", (route) =>
		route.request().method() === "DELETE"
			? route.fulfill({ status: 204 })
			: route.fulfill({
					json: { playlist: "/api/v1/camera-pilot/media/sample" },
				}),
	);
	await page.goto("/#cameras");

	// Act
	await page.getByRole("button", { name: "Watch live" }).click();

	// Assert
	await expect
		.poll(
			() =>
				page.evaluate(
					() =>
						(window as { playerConfig?: { lowLatencyMode: boolean } })
							.playerConfig?.lowLatencyMode,
				),
			{ message: "The player should not hold video back" },
		)
		.toBe(true);
});

test("live edge playback starts with the newest complete segment in the bundled HLS player", async ({
	page,
}) => {
	// Arrange
	await pairedWall(page);
	const source = "/api/v1/camera-pilot/media/demo/";
	const playlist = [
		"#EXTM3U",
		"#EXT-X-VERSION:3",
		"#EXT-X-TARGETDURATION:4",
		"#EXT-X-MEDIA-SEQUENCE:10",
		...Array.from(
			{ length: 7 },
			(_, segment) => `#EXTINF:4.000,\nclip-${segment}.ts`,
		),
		"",
	].join("\n");
	await page.route("**/api/v1/camera-pilot/cameras/*/stream", (route) =>
		route.fulfill({ json: { playlist: `${source}wall.m3u8` } }),
	);
	await page.route("**/api/v1/camera-pilot/media/demo/wall.m3u8", (route) =>
		route.fulfill({
			body: playlist,
			contentType: "application/vnd.apple.mpegurl",
		}),
	);
	await page.route("**/api/v1/camera-pilot/media/demo/*.ts", (route) =>
		route.abort(),
	);
	await page.goto("/#cameras");
	const first = page.waitForRequest("**/api/v1/camera-pilot/media/demo/*.ts");

	// Act
	await page.getByRole("button", { name: "Watch live" }).click();
	const request = await first;

	// Assert
	expect(
		new URL(request.url()).pathname,
		"Start with the latest published segment",
	).toBe(`${source}clip-6.ts`);
	expect(
		request.headers()["x-homeos-camera-proof"],
		"The live-edge request is still paired",
	).toBeTruthy();
});

test("a delayed tile returns to the live edge without opening another relay", async ({
	page,
}) => {
	// Arrange
	await pairedWall(page);
	let starts = 0;
	await page.route("**/api/v1/camera-pilot/cameras/*/stream", (route) => {
		if (route.request().method() === "DELETE")
			return route.fulfill({ status: 204 });
		starts++;
		return route.fulfill({
			json: { playlist: "/api/v1/camera-pilot/media/demo" },
		});
	});
	await page.route("**/camera-player/hls.light.min.js", (route) =>
		route.fulfill({
			contentType: "text/javascript",
			body: `window.Hls = class {
					static Events = { ERROR: "error", LEVEL_LOADED: "loaded" };
					static isSupported() { return true; }
					liveSyncPosition = 21;
					on() {}
					loadSource() {}
					destroy() {}
					attachMedia(video) {
						let time = 12;
						let playing = false;
						video.addEventListener("pause", () => { this.liveSyncPosition = null; }, { once: true });
						Object.defineProperty(video, "currentTime", {
							configurable: true,
							get: () => time,
							set: value => {
								video.dispatchEvent(new Event("seeking"));
								time = value;
								video.dispatchEvent(new Event("timeupdate"));
							}
						});
						video.play = async () => {
							if (playing) return;
							playing = true;
							video.dispatchEvent(new Event("playing"));
						};
					}
				};`,
		}),
	);
	await page.goto("/#cameras");
	const tile = page.getByRole("article", { name: "Sample front entry" });
	const video = tile.locator("video");
	const jump = tile.getByRole("button", { name: "Go live", exact: true });

	// Act
	await tile.getByRole("button", { name: "Watch live" }).click();
	await expect(
		tile.getByText("Behind live", { exact: true }),
		"Old footage must not be labeled live",
	).toBeVisible();
	await video.dispatchEvent("waiting");
	await video.dispatchEvent("playing");
	await expect(
		tile.getByText("Waiting for video…"),
		"A repeated playing event alone cannot confirm a new frame",
	).toBeVisible();
	await jump.click();

	// Assert
	await expect(
		tile.getByText("Live video", { exact: true }),
		"Returning to the newest position restores playback",
	).toBeVisible();
	expect(
		await video.evaluate((element: HTMLVideoElement) => element.currentTime),
		"The player seeks to the stream's live sync point",
	).toBe(21);
	expect(starts, "Seeking reuses the protected relay").toBe(1);
	await expect(
		jump,
		"No catch-up action remains at the live position",
	).toHaveCount(0);
	await video.dispatchEvent("pause");
	await expect(
		tile.getByText("Paused", { exact: true }),
		"A paused frame loses the live indicator",
	).toBeVisible();
	await video.dispatchEvent("timeupdate");
	await expect(jump, "A paused video can still return to live").toBeVisible();
	await jump.click();
	await expect
		.poll(() => starts, {
			message: "Without a live position the tile starts one new relay",
		})
		.toBe(2);
	await expect(
		tile.getByText("Behind live", { exact: true }),
		"The replacement monitors its own stream",
	).toBeVisible();
	await tile.getByRole("button", { name: "Close camera" }).click();
	await video.dispatchEvent("playing");
	await expect(
		tile.getByText("Ready", { exact: true }),
		"Detached listeners cannot revive a closed tile",
	).toBeVisible();

	await expect(jump, "Closing a camera clears its live action").toHaveCount(0);
});

test("the live edge keeps partial-segment hold-back across playlist refreshes", async ({
	page,
}) => {
	// Arrange
	await pairedWall(page);
	await page.route("**/camera-player/hls.light.min.js", (route) =>
		route.fulfill({
			contentType: "text/javascript",
			body: `window.Hls = class {
					static Events = { ERROR: "error", LEVEL_LOADED: "loaded" };
					static isSupported() { return true; }
					config = {};
					set targetLatency(seconds) {
						this.config.liveSyncDuration = seconds;
						this.changes = (this.changes ?? 0) + 1;
					}
					on(event, callback) {
						if (event === "loaded") this.loaded = callback;
					}
					loadSource() {}
					destroy() {}
					attachMedia(video) {
						const reload = partHoldBack => this.loaded("loaded", {
							details: { live: true, targetduration: 4, partHoldBack }
						});
						for (let i = 0; i < 3; i++) reload(0.8);
						video.dataset.partial = String(this.config.liveSyncDuration);
						video.dataset.changes = String(this.changes);
						reload(0);
						video.dataset.full = String(this.config.liveSyncDuration);
					}
				};`,
		}),
	);
	await page.route("**/api/v1/camera-pilot/cameras/*/stream", (route) =>
		route.fulfill({ json: { playlist: "/api/v1/camera-pilot/media/demo" } }),
	);
	await page.goto("/#cameras");
	const video = page
		.getByRole("article", { name: "Sample front entry" })
		.locator("video");
	// Act
	await page.getByRole("button", { name: "Watch live" }).click();
	// Assert
	await expect(
		video,
		"The advertised shorter hold-back applies",
	).toHaveAttribute("data-partial", "0.8");
	await expect(
		video,
		"Refreshing a playlist must not reset adaptive stall recovery",
	).toHaveAttribute("data-changes", "1");
	await expect(
		video,
		"A full-segment playlist returns to the segment count",
	).toHaveAttribute("data-full", "undefined");
});

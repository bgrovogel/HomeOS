import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { apiPort } from "../dev-ports";
import { expect, test } from "./fixtures";

const api = `http://127.0.0.1:${apiPort()}`;

const morning = new Date("2028-02-29T09:00:00");

type FakeSpeech = {
	availability?: string;
	transcript?: string;
	error?: string;
	missing?: boolean;
};

// Replaces the browser recognizer so tests never use a microphone or a speech service.
async function fakeSpeech(page: Page, speech: FakeSpeech) {
	await page.addInitScript((options: FakeSpeech) => {
		const scope = window as unknown as Record<string, unknown>;
		if (options.missing) {
			delete scope.SpeechRecognition;
			delete scope.webkitSpeechRecognition;
			return;
		}
		class FakeRecognition {
			onresult: ((event: unknown) => void) | null = null;
			onerror: ((event: unknown) => void) | null = null;
			onend: (() => void) | null = null;
			processLocally = false;
			constructor() {
				scope.speechSessions = Number(scope.speechSessions ?? 0) + 1;
			}
			start() {
				scope.speechLocal = this.processLocally;
				setTimeout(() => {
					if (options.error) this.onerror?.({ error: options.error });
					else
						this.onresult?.({
							results: [[{ transcript: options.transcript ?? "" }]],
						});
					this.onend?.();
				}, 20);
			}
			stop() {}
			abort() {}
			static async available() {
				return options.availability ?? "available";
			}
			static async install() {
				return false;
			}
		}
		Object.defineProperty(window, "SpeechRecognition", {
			value: FakeRecognition,
			configurable: true,
		});
		Object.defineProperty(window, "webkitSpeechRecognition", {
			value: FakeRecognition,
			configurable: true,
		});
	}, speech);
}

async function ask(page: Page, command: string) {
	const dialog = page.getByRole("dialog", { name: "Ask HomeOS" });
	if (!(await dialog.isVisible()))
		await page.getByRole("button", { name: "Ask HomeOS" }).click();
	await dialog.getByRole("textbox", { name: "Command" }).fill(command);
	await dialog.getByRole("button", { name: "Run" }).click();
	return dialog;
}

test("Profiles and Ask HomeOS share labelled controls that fit a compact screen", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 320, height: 720 });
	await page.emulateMedia({ colorScheme: "dark" });
	await page.goto("/#profiles");
	const profile = page.getByRole("main");
	await expect(
		profile.getByLabel("Profile name", { exact: true }),
		"Wait for the household editor",
	).toBeVisible();

	// Act
	await page.getByRole("button", { name: "Ask HomeOS", exact: true }).click();
	const dialog = page.getByRole("dialog", { name: "Ask HomeOS" });
	await dialog.getByLabel("Command", { exact: true }).focus();

	// Assert
	await expect(
		profile.locator("hos-field #profile-name"),
		"Adding a profile uses the standard field",
	).toHaveAccessibleName("Profile name");
	await expect(
		dialog.locator("hos-field input").first(),
		"The request field needs a persistent label",
	).toHaveAccessibleName("Command");
	await expect(
		dialog.getByRole("textbox", { name: "Command", exact: true }),
		"Projected controls must receive keyboard focus",
	).toBeFocused();
	for (const surface of [profile, dialog]) {
		const dimensions = await surface.evaluate((element) => ({
			fits: element.scrollWidth <= element.clientWidth,
			minimum: Math.min(
				...[...element.querySelectorAll("button")]
					.filter((button) => button.getClientRects().length)
					.map((button) => button.getBoundingClientRect().height),
			),
		}));
		expect(dimensions.fits, "The controls should fit a compact viewport").toBe(
			true,
		);
		expect(
			dimensions.minimum,
			"Every action should have a complete touch target",
		).toBeGreaterThanOrEqual(44);
	}
	await page.keyboard.press("Escape");
	await expect(
		dialog,
		"Keyboard users should be able to return to the profiles",
	).toBeHidden();
});

test("typed timers count down, pause, resume and chime once when finished", async ({
	page,
}) => {
	await page.clock.install({ time: morning });
	await page.goto("/");
	const dialog = await ask(page, "Set a timer for 1 minute called Tea");
	await expect(
		dialog.getByRole("status"),
		"Starting a timer should be confirmed",
	).toHaveText("Tea started. Keep HomeOS open for the chime.");
	const header = page.getByRole("button", { name: /^Tea · / });
	await expect(header, "The header should show the running timer").toHaveText(
		/^Tea · 00:(01:00|00:5\d)$/,
	);
	await dialog.getByRole("button", { name: "Pause Tea" }).click();
	const remaining = dialog
		.getByRole("listitem")
		.filter({ hasText: "Tea" })
		.locator("b");
	await expect(
		dialog.getByRole("button", { name: "Resume Tea" }),
		"Prerequisite: the timer is paused",
	).toBeVisible();
	const left = (await remaining.textContent()) ?? "";
	await page.clock.runFor(10_000);
	await expect(remaining, "A paused timer keeps its remaining time").toHaveText(
		left,
	);
	await expect(
		page.getByRole("button", { name: "Timers paused" }),
		"The header should say when every timer is paused",
	).toBeVisible();
	await dialog.getByRole("button", { name: "Resume Tea" }).click();
	await page.clock.runFor(1_000);
	await expect(header, "Resuming continues the countdown").toHaveText(
		/^Tea · 00:00:[45]\d$/,
	);
	const saved = await page.evaluate(
		() => localStorage.getItem("homeos.timers.v1") ?? "",
	);
	expect(saved, "Timers are saved as deadlines in this browser").toContain(
		'"name":"Tea"',
	);
	await dialog.getByRole("button", { name: "Close" }).click();
	await page.clock.runFor(60_000);
	await expect(dialog, "A finished timer reopens the assistant").toBeVisible();
	await expect(
		dialog.getByText("Done"),
		"The finished timer should say Done",
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Tea · Done" }),
		"The header should ring",
	).toHaveClass(/ring/);
	await dialog.getByRole("button", { name: "Dismiss Tea" }).click();
	await expect(
		page.getByRole("button", { name: /^Tea · / }),
		"Dismissing removes the timer",
	).toHaveCount(0);
	await dialog
		.getByRole("textbox", { name: "Command" })
		.fill("set a timer for 25 hours");
	await dialog.getByRole("button", { name: "Run" }).click();
	await expect(
		dialog.getByRole("status"),
		"Unsupported timers explain the grammar",
	).toContainText("Set a timer for 10 minutes");
});

test("a spoken grocery addition waits for the transcript check, then adds once", async ({
	page,
	request,
}) => {
	await fakeSpeech(page, {
		transcript: "Please add star fruit and rye flour to my grocery list",
	});
	await page.goto("/");
	await page.getByRole("button", { name: "Ask HomeOS" }).click();
	const dialog = page.getByRole("dialog", { name: "Ask HomeOS" });
	await dialog.getByRole("button", { name: "Speak" }).click();
	await expect(
		dialog.getByRole("textbox", { name: "Command" }),
		"The transcript should fill the command",
	).toHaveValue("Please add star fruit and rye flour to my grocery list");
	await expect(
		dialog.getByRole("status"),
		"Spoken groceries wait for review",
	).toHaveText("Check the transcript, then tap Run to add groceries.");
	expect(
		await page.evaluate(
			() => (window as unknown as { speechLocal: boolean }).speechLocal,
		),
		"Recognition must be requested on the device",
	).toBe(true);
	const before = await (
		await request.get(`${api}/api/v1/household/groceries`)
	).text();
	expect(before, "Nothing is added before Run").not.toContain("star fruit");
	await dialog.getByRole("button", { name: "Run" }).click();
	await expect(
		dialog.getByRole("status"),
		"The addition should be confirmed",
	).toHaveText("On your grocery list: star fruit, rye flour");
	await dialog.getByRole("button", { name: "Close" }).click();
	await page.goto("/#groceries");
	await expect(
		page.getByRole("checkbox", { name: "Purchased star fruit" }),
		"The grocery screen should show the spoken item",
	).toBeVisible();
	await expect(
		page.getByRole("checkbox", { name: "Purchased rye flour" }),
		"Every spoken item should be added",
	).toBeVisible();
});

test("scheduled and moved appointments wait for review and refresh the calendar", async ({
	page,
	request,
}) => {
	await page.clock.setFixedTime(morning);
	await page.goto("/");
	let dialog = await ask(page, "Schedule kite parade today at 8 AM");
	await expect(
		dialog.getByRole("textbox", { name: "Event title" }),
		"The title should be proposed",
	).toHaveValue("kite parade");
	await expect(
		dialog.getByLabel("Event date"),
		"Today follows the screen's date",
	).toHaveValue("2028-02-29");
	await expect(
		dialog.getByLabel("Event time"),
		"8 AM uses the 24-hour clock",
	).toHaveValue("08:00");
	await expect(
		dialog.getByRole("combobox", { name: "Event owner" }),
		"New events belong to Family",
	).toHaveValue("Family");
	await dialog
		.getByRole("combobox", { name: "Event owner" })
		.selectOption("Alex");
	await dialog.getByRole("button", { name: "Save event" }).click();
	await expect(
		dialog.getByRole("status"),
		"Saving should be confirmed",
	).toHaveText("Saved to HomeOS for 2028-02-29.");
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(
		page.getByRole("article", { name: "Calendar" }).getByText("kite parade"),
		"The calendar refreshes after a reviewed save",
	).toBeVisible();

	dialog = await ask(page, "Move kite parade to Friday at 6 PM");
	await expect(
		dialog.getByLabel("Event date"),
		"Friday follows the screen's date",
	).toHaveValue("2028-03-03");
	await dialog.getByRole("button", { name: "Discard" }).click();
	await expect(
		dialog.getByRole("status"),
		"Discarding changes nothing",
	).toHaveText("No calendar changes made.");
	const kept = await (
		await request.get(`${api}/api/v1/calendar/agenda?day=2028-03-03`)
	).text();
	expect(kept, "A discarded move must not be saved").not.toContain(
		"kite parade",
	);

	await ask(page, "Move kite parade to Friday at 6 PM");
	await expect(
		dialog.getByRole("status"),
		"The review must have read the appointment before another screen edits it",
	).toHaveText("Review the changes before saving.");
	const agenda = await (
		await request.get(`${api}/api/v1/calendar/agenda?day=2028-02-29`)
	).json();
	const entry = (agenda as { id: string; name: string }[]).find(
		(item) => item.name === "kite parade",
	);
	expect(
		entry,
		"Prerequisite: the saved appointment should be in the agenda",
	).toBeDefined();
	const current = await request.get(
		`${api}/api/v1/calendar/appointments/${entry?.id}`,
	);
	const changed = await request.put(
		`${api}/api/v1/calendar/appointments/${entry?.id}`,
		{
			headers: { "If-Match": current.headers().etag ?? "" },
			data: {
				...(await current.json()),
				notes: "Changed on another screen",
				category: "Outdoors",
			},
		},
	);
	expect(
		changed.ok(),
		"Prerequisite: another screen changes the appointment",
	).toBe(true);
	await dialog.getByRole("button", { name: "Save event" }).click();
	await expect(
		dialog.getByRole("status"),
		"A stale review must not overwrite the newer appointment",
	).toHaveText("Calendar changed. Please start again.");

	await ask(page, "Move kite parade to Friday at 6 PM");
	await dialog.getByRole("button", { name: "Save event" }).click();
	await expect(
		dialog.getByRole("status"),
		"A current review saves the move",
	).toHaveText("Saved to HomeOS for 2028-03-03.");
	const moved = await (
		await request.get(`${api}/api/v1/calendar/agenda?day=2028-03-03`)
	).text();
	expect(moved, "The confirmed move should persist").toContain("kite parade");
	const reopened = await request.get(
		`${api}/api/v1/calendar/appointments/${entry?.id}`,
	);
	const saved = await reopened.json();
	expect(
		saved.category,
		"Rescheduling must retain the category after reloading the event",
	).toBe("Outdoors");
});

test("speech degrades without the API, without on-device support or permission, and devices are refused", async ({
	page,
}) => {
	await fakeSpeech(page, { missing: true });
	await page.goto("/");
	await page.getByRole("button", { name: "Ask HomeOS" }).click();
	const dialog = page.getByRole("dialog", { name: "Ask HomeOS" });
	await expect(
		dialog.getByRole("button", { name: "Speak" }),
		"Speech is disabled without the Web Speech API",
	).toBeDisabled();
	await expect(
		dialog.getByText(
			"Speech is not available in this browser. Type your request instead.",
		),
		"The fallback should be explained",
	).toBeVisible();
	await ask(page, "turn on the kitchen lights");
	await expect(
		dialog.getByRole("status"),
		"Device commands are refused",
	).toHaveText(
		"HomeOS does not control devices from commands. Nothing was sent to any device.",
	);
	const scan = await new AxeBuilder({ page }).include("dialog").analyze();
	expect(scan.violations, "The assistant dialog should pass axe").toEqual([]);
});

test("speech refuses remote recognition and reports a blocked microphone", async ({
	browser,
}) => {
	for (const [speech, message, sessions] of [
		[
			{ availability: "unavailable" },
			"On-device speech is not available in this browser. Type your request instead.",
			0,
		],
		[
			{ error: "not-allowed" },
			"Microphone unavailable. Check browser permission or use the keyboard.",
			1,
		],
		[
			{ transcript: "" },
			"Could not recognize that. Try again or type below.",
			1,
		],
	] as const) {
		const page = await browser.newPage({
			baseURL: test.info().project.use.baseURL ?? "",
		});
		await fakeSpeech(page, speech);
		await page.goto("/");
		await page.getByRole("button", { name: "Ask HomeOS" }).click();
		const dialog = page.getByRole("dialog", { name: "Ask HomeOS" });
		await dialog.getByRole("button", { name: "Speak" }).click();
		await expect(
			dialog.getByRole("status"),
			"Each speech failure should be explained",
		).toHaveText(message);
		await expect(
			dialog.getByRole("button", { name: "Speak" }),
			"Speech can be retried",
		).toBeEnabled();
		expect(
			await page.evaluate(() =>
				Number(
					(window as unknown as { speechSessions?: number }).speechSessions ??
						0,
				),
			),
			"Remote recognition must never start",
		).toBe(sessions);
		await page.close();
	}
});

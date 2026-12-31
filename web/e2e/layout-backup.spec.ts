import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
const selected = (page: Page) =>
	page
		.getByLabel("Active dashboard", { exact: true })
		.locator("option:checked");
const fileFor = (page: Page) =>
	page.getByLabel("Choose backup file", { exact: true });

async function manage(page: Page) {
	await page.goto("/#overview");
	await page.getByText("Manage dashboards", { exact: true }).click();
	await button(page, "Backup and restore").click();
}
async function download(page: Page) {
	const downloaded = page.waitForEvent("download");
	await button(page, "Download backup").click();
	const file = await downloaded;
	return {
		name: file.suggestedFilename(),
		mimeType: "application/json",
		buffer: await readFile(await file.path()),
	};
}

test("download, preview, cancel, replace and undo a library on a phone", async ({
	page,
}) => {
	// Arrange
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/#overview");
	await page.getByText("Manage dashboards", { exact: true }).click();
	const title = page.getByLabel("Dashboard name", { exact: true });
	await title.fill("Kitchen wall");
	await button(page, "New dashboard").click();
	await page.getByText("Display settings", { exact: true }).click();
	const width = page.getByLabel("Calendar width", { exact: true });
	await width.selectOption("compact");
	await button(page, "Backup and restore").click();
	const file = await download(page);
	await button(page, "Close backup").click();
	await width.selectOption("full");
	await title.fill("Worktop");
	await button(page, "Rename dashboard").click();
	await button(page, "Backup and restore").click();
	const choose = fileFor(page);

	// Act
	await choose.setInputFiles(file);
	const apply = button(page, "Restore dashboards");
	await expect(
		page.getByText("Kitchen wall", { exact: true }),
		"The file lists the original name",
	).toBeVisible();
	await expect(
		selected(page),
		"Preview cannot affect the current screen",
	).toHaveText("Worktop");
	await expect(
		apply,
		"Replacing a collection requires confirmation",
	).toBeDisabled();
	await button(page, "Cancel restore").click();
	await choose.setInputFiles(file);
	await page.getByRole("checkbox", { name: /Replace .* dashboards/ }).check();
	await apply.click();

	// Assert
	await expect(
		selected(page),
		"Active board from the file is selected",
	).toHaveText("Kitchen wall");
	await expect(width, "The previous compact calendar is recovered").toHaveValue(
		"compact",
	);
	await button(page, "Undo restore").click();
	await expect(width, "Undo recovers the width that was replaced").toHaveValue(
		"full",
	);
	await expect(
		selected(page),
		"Undo restores the entire prior collection",
	).toHaveText("Worktop");
	await page.reload();
	await expect(selected(page), "The rollback survives a reload").toHaveText(
		"Worktop",
	);
});

test("invalid files cannot leave a previous restore primed", async ({
	page,
}) => {
	// Arrange
	await manage(page);
	const saved = await download(page);
	const choose = fileFor(page);
	await choose.setInputFiles(saved);
	const confirm = page.getByRole("checkbox", { name: /Replace .* dashboard/ });
	await confirm.check();

	// Act
	await choose.setInputFiles({
		...saved,
		buffer: Buffer.from('{"version":999}'),
	});

	// Assert
	await expect(
		page.getByRole("alert").filter({ hasText: /valid HomeOS/ }),
		"Incompatible files have a clear local error",
	).toBeVisible();
	await expect(confirm, "A previous confirmation cannot be reused").toHaveCount(
		0,
	);
	await expect(
		button(page, "Restore dashboards"),
		"The last valid file cannot be restored by mistake",
	).toHaveCount(0);
	await expect(
		selected(page),
		"Invalid file leaves the session alone",
	).toHaveText("Overview");
});

test("a local edit to the same dashboard invalidates the replacement preview", async ({
	page,
}) => {
	// Arrange
	await manage(page);
	const saved = await download(page);
	const pick = fileFor(page);
	await pick.setInputFiles(saved);
	const consent = page.getByRole("checkbox", { name: /Replace .* dashboard/ });
	await consent.check();

	// Act
	await page.getByText("Display settings", { exact: true }).click();
	const width = page.getByLabel("Calendar width", { exact: true });
	await width.selectOption("compact");

	// Assert
	await expect(
		consent,
		"The approval applies only to the exact layout that was reviewed",
	).toHaveCount(0);
	await expect(
		button(page, "Restore dashboards"),
		"A new file review is required before replacing a more recent edit",
	).toHaveCount(0);
	await expect(
		width,
		"Discarding a stale preview does not roll back the user's newer widget change",
	).toHaveValue("compact");
});

test("profile changes discard confirmation and only confirmed restore publishes a layout", async ({
	page,
	context,
}) => {
	// Arrange
	let revision = "";
	let boards: unknown[] = [];
	let updates = 0;
	await context.route("**/api/v1/household/layouts/*", async (route) => {
		if (route.request().method() === "PUT") {
			updates++;
			boards = (route.request().postDataJSON() as { boards: unknown[] }).boards;
			revision = updates.toString().padStart(32, "0");
		}
		await route.fulfill({ json: { revision, boards } });
	});
	await page.goto("/#overview");
	await page.getByText("Manage dashboards", { exact: true }).click();
	const profile = page.getByLabel("Layout profile", { exact: true });
	await profile.selectOption({ label: "Family" });
	await page.getByRole("button", { name: "Set up sync", exact: true }).click();
	await page
		.getByRole("button", { name: "Share layouts", exact: true })
		.click();
	await expect(
		page.getByText("Family · Sync on", { exact: true }),
		"The owner enabled sharing",
	).toBeVisible();

	await button(page, "Backup and restore").click();
	const saved = await download(page);
	const choose = fileFor(page);
	await choose.setInputFiles(saved);
	const agree = page.getByRole("checkbox", { name: /on all linked displays/ });
	await expect(
		agree,
		"A shared restore identifies the linked displays",
	).toBeEnabled();
	await agree.check();
	await profile.selectOption({ label: "This display" });
	await expect(
		agree,
		"Changing profile invalidates destructive consent",
	).toHaveCount(0);
	await expect(
		choose,
		"Downloads can only be restored into the explicitly chosen profile",
	).toHaveCount(0);
	await page
		.getByLabel("Dashboard name", { exact: true })
		.fill("Original private");
	await button(page, "Rename dashboard").click();
	await profile.selectOption({ label: "Family" });
	await page.getByLabel("Dashboard name", { exact: true }).fill("Second board");
	await button(page, "New dashboard").click();
	await expect
		.poll(() => updates, "The second board was saved before preview")
		.toBe(2);

	// Act
	await button(page, "Backup and restore").click();
	await choose.setInputFiles(saved);
	await expect(agree, "A new review needs new confirmation").not.toBeChecked();
	await expect(
		button(page, "Restore dashboards"),
		"A file alone cannot overwrite a linked profile",
	).toBeDisabled();
	expect(updates, "A preview is local, even when syncing").toBe(2);
	await agree.check();
	await button(page, "Restore dashboards").click();

	// Assert
	await expect
		.poll(() => updates, "Only the confirmation writes one new revision")
		.toBe(3);
	expect(boards, "All boards are replaced in one hub update").toHaveLength(1);
	expect(
		JSON.stringify(boards),
		"Each display keeps its own filters",
	).not.toContain("preferences");
	await page.getByText("Manage dashboards", { exact: true }).click();
	await profile.selectOption({ label: "This display" });
	await expect(
		selected(page),
		"A shared restore leaves the private collection alone",
	).toHaveText("Original private");
});

test("a file that finishes reading late cannot replace a newer file", async ({
	page,
}) => {
	// Arrange
	await manage(page);
	const saved = await download(page);
	const choose = fileFor(page);
	await page.evaluate(() => {
		const read = File.prototype.arrayBuffer;
		File.prototype.arrayBuffer = async function () {
			const bytes = await read.call(this);
			if (this.name === "slow.json")
				await new Promise<void>((resolve) =>
					window.addEventListener("finish-file", () => resolve(), {
						once: true,
					}),
				);
			return bytes;
		};
	});
	await choose.setInputFiles({ ...saved, name: "slow.json" });
	await expect(
		page.getByText("Checking layouts…"),
		"The original request is still pending",
	).toBeVisible();

	// Act
	await choose.setInputFiles({
		...saved,
		name: "wrong.json",
		buffer: Buffer.from("bad"),
	});
	await page
		.getByRole("alert")
		.filter({ hasText: /valid HomeOS/ })
		.waitFor();
	await page.evaluate(() => window.dispatchEvent(new Event("finish-file")));
	await page.getByLabel("Layout profile", { exact: true }).focus();

	// Assert
	await expect(
		button(page, "Restore dashboards"),
		"The slow file cannot replace the newer selection",
	).toHaveCount(0);
	await expect(
		page.getByRole("alert").filter({ hasText: /valid HomeOS/ }),
		"The latest error remains readable",
	).toBeVisible();
});

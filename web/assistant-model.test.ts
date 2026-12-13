import { expect, test } from "vitest";
import {
	canPause,
	formatRemaining,
	loadTimers,
	needsTranscriptCheck,
	nextTimer,
	ownerChoices,
	parseReply,
	ringFinished,
	startTimer,
	togglePause,
} from "./src/features/assistant/command-model";

const draft = {
	name: "Soccer",
	person: "Family",
	day: "2028-03-01",
	time: "17:00:00",
	end: null,
	repeat: "None",
	until: null,
	location: null,
	notes: null,
};

test("command replies are validated before the dashboard acts on them", () => {
	// Arrange
	const replies = [
		{ kind: "timer", seconds: 600, name: null, message: null },
		{ kind: "groceries", items: ["milk", "eggs"] },
		{ kind: "review", action: "create", id: null, tag: null, draft },
		{ kind: "message", message: "Try one of the examples below." },
	];
	// Act
	const parsed = replies.map((reply) => parseReply(reply).kind);
	// Assert
	expect(parsed, "Every known reply kind should be accepted").toEqual([
		"timer",
		"groceries",
		"review",
		"message",
	]);
});

test("malformed command replies are refused", () => {
	// Arrange
	const replies = [
		{ kind: "timer", seconds: 86401 },
		{ kind: "timer", seconds: 0 },
		{ kind: "groceries", items: [] },
		{ kind: "review", action: "move", id: "abc", tag: null, draft },
		{ kind: "review", action: "move", id: null, tag: '"1"', draft },
		{ kind: "review", action: "delete", draft },
		{ kind: "device", message: "On" },
		{ kind: "message", message: "" },
	];
	// Act
	const failures = replies.filter((reply) => {
		try {
			parseReply(reply);
			return false;
		} catch {
			return true;
		}
	});
	// Assert
	expect(failures.length, "Every malformed reply should throw").toBe(
		replies.length,
	);
});

test("a move review keeps its appointment and version", () => {
	// Arrange
	const reply = { kind: "review", action: "move", id: "a1", tag: '"7"', draft };
	// Act
	const parsed = parseReply(reply);
	// Assert
	expect(parsed, "The move should carry the reviewed version").toMatchObject({
		id: "a1",
		tag: '"7"',
	});
});

test("only spoken grocery additions wait for a transcript check", () => {
	// Arrange
	const phrases = [
		"Add milk to my grocery list",
		"put eggs on groceries",
		"Schedule soccer tomorrow at 5 PM",
		"add soccer tomorrow",
		"shopping list add milk",
	];
	// Act
	const checks = phrases.map(needsTranscriptCheck);
	// Assert
	expect(checks, "Only add or put phrases naming a list should wait").toEqual([
		true,
		true,
		false,
		false,
		false,
	]);
});

test("saved timers survive reloads and malformed storage is ignored", () => {
	// Arrange
	const saved = JSON.stringify([
		{ id: "t1", name: "Tea", end: 5000 },
		{ id: "t2", name: "Rice", end: 9000, paused: 3000, rang: false },
	]);
	// Act
	const timers = loadTimers(saved);
	const broken = [
		loadTimers(null),
		loadTimers("{"),
		loadTimers('[{"id":"t1"}]'),
		loadTimers('[{"id":"t1","name":"Tea","end":1,"paused":0}]'),
	];
	// Assert
	expect(
		timers.map((timer) => timer.name),
		"Valid timers load",
	).toEqual(["Tea", "Rice"]);
	expect(broken, "Missing or malformed storage starts empty").toEqual([
		[],
		[],
		[],
		[],
	]);
});

test("unnamed timers are numbered and store an absolute deadline", () => {
	// Arrange
	const existing = startTimer([], 60, "Pasta", 1000, "one");
	// Act
	const timers = startTimer(existing, 600, null, 2000, "two");
	// Assert
	expect(timers, "The second unnamed timer should be Timer 2").toEqual([
		{ id: "one", name: "Pasta", end: 61000 },
		{ id: "two", name: "Timer 2", end: 602000 },
	]);
});

test("remaining time is shown as hours, minutes and seconds", () => {
	// Arrange
	const timer = { id: "t", name: "Bake", end: 3_725_000 };
	// Act
	const shown = [
		formatRemaining(timer, 0),
		formatRemaining(timer, 3_724_001),
		formatRemaining(timer, 3_725_000),
		formatRemaining({ ...timer, paused: 61_000 }, 9_999_999),
	];
	// Assert
	expect(
		shown,
		"Partial seconds round up and finished timers say Done",
	).toEqual(["01:02:05", "00:00:01", "Done", "00:01:01"]);
});

test("pausing keeps the time left and resuming restarts from it", () => {
	// Arrange
	const timer = { id: "t", name: "Tea", end: 10_000 };
	// Act
	const paused = togglePause(timer, 4_000);
	const resumed = togglePause(paused, 50_000);
	const late = togglePause(timer, 20_000);
	// Assert
	expect(paused, "Pausing stores six seconds left").toEqual({
		...timer,
		paused: 6_000,
	});
	expect(resumed, "Resuming sets a new deadline").toEqual({
		id: "t",
		name: "Tea",
		end: 56_000,
	});
	expect(late.paused, "A paused timer keeps at least one millisecond").toBe(1);
	expect(
		[canPause(timer, 9_999), canPause(timer, 10_000), canPause(paused, 99_999)],
		"Only running or paused timers can be paused or resumed",
	).toEqual([true, false, true]);
});

test("a finished timer chimes once and keeps ringing until dismissed", () => {
	// Arrange
	const timers = [
		{ id: "a", name: "Tea", end: 1_000 },
		{ id: "b", name: "Rice", end: 9_000 },
		{ id: "c", name: "Paused", end: 500, paused: 2_000 },
	];
	// Act
	const first = ringFinished(timers, 1_000);
	const again = ringFinished(first.timers, 2_000);
	const quiet = ringFinished(timers, 999);
	// Assert
	expect(first, "The first check should chime and mark the timer").toEqual({
		chime: true,
		ringing: true,
		timers: [{ ...timers[0], rang: true }, timers[1], timers[2]],
	});
	expect(again.chime, "A rung timer should not chime again").toBe(false);
	expect(again.ringing, "A rung timer keeps the header ringing").toBe(true);
	expect(quiet, "Nothing rings before the deadline").toEqual({
		chime: false,
		ringing: false,
		timers,
	});
	expect(timers[0], "The original timers stay unchanged").not.toHaveProperty(
		"rang",
	);
});

test("the header shows the running timer that finishes first", () => {
	// Arrange
	const timers = [
		{ id: "a", name: "Later", end: 9_000 },
		{ id: "b", name: "Paused", end: 100, paused: 50 },
		{ id: "c", name: "Sooner", end: 3_000 },
	];
	// Act
	const first = nextTimer(timers);
	const none = nextTimer(timers.filter((timer) => timer.paused));
	// Assert
	expect(first?.name, "The earliest running deadline should be shown").toBe(
		"Sooner",
	);
	expect(none, "Paused timers are not shown as running").toBeUndefined();
});

test("owner choices start with Family and include the proposed owner once", () => {
	// Arrange
	const owners = ["Alex", "Family", "Sam"];
	// Act
	const choices = ownerChoices(owners, "Alex");
	const extra = ownerChoices([], "Jordan");
	// Assert
	expect(choices, "Duplicates are removed").toEqual(["Family", "Alex", "Sam"]);
	expect(extra, "An unknown owner is still offered").toEqual([
		"Family",
		"Jordan",
	]);
});

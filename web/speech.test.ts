import { afterEach, expect, test, vi } from "vitest";
import {
	findRecognizer,
	type ListenOutcome,
	listenOnce,
	prepareLocalSpeech,
	type Recognizer,
	type RecognizerClass,
} from "./src/features/assistant/speech";

afterEach(() => {
	vi.useRealTimers();
});

function fakeRecognizer(options: {
	available?: string | Error;
	install?: boolean;
	startError?: boolean;
}) {
	const sessions: Recognizer[] = [];
	class FakeRecognition implements Recognizer {
		lang = "";
		interimResults = true;
		maxAlternatives = 5;
		continuous = true;
		processLocally = false;
		onresult: Recognizer["onresult"] = null;
		onerror: Recognizer["onerror"] = null;
		onend: Recognizer["onend"] = null;
		readonly calls: string[] = [];
		constructor() {
			sessions.push(this);
		}
		start() {
			if (options.startError) throw new Error("busy");
			this.calls.push("start");
		}
		stop() {
			this.calls.push("stop");
			this.onend?.();
		}
		abort() {
			this.calls.push("abort");
			this.onend?.();
		}
		static available = vi.fn(async () => {
			if (options.available instanceof Error) throw options.available;
			return options.available ?? "available";
		});
		static install = vi.fn(async () => options.install ?? false);
	}
	return { recognizer: FakeRecognition as RecognizerClass, sessions };
}

test("the recognizer is feature detected with the WebKit prefix as a fallback", () => {
	// Arrange
	const standard = class {};
	const prefixed = class {};
	// Act
	const found = [
		findRecognizer({
			SpeechRecognition: standard,
			webkitSpeechRecognition: prefixed,
		}),
		findRecognizer({ webkitSpeechRecognition: prefixed }),
		findRecognizer({}),
		findRecognizer({ SpeechRecognition: "not a constructor" }),
	];
	// Assert
	expect(found, "Missing or invalid recognizers are reported as null").toEqual([
		standard,
		prefixed,
		null,
		null,
	]);
});

test("speech runs only when on-device recognition is available or installs", async () => {
	// Arrange
	const cases = [
		fakeRecognizer({ available: "available" }),
		fakeRecognizer({ available: "downloadable", install: true }),
		fakeRecognizer({ available: "downloading", install: false }),
		fakeRecognizer({ available: "unavailable", install: true }),
		fakeRecognizer({ available: new Error("policy") }),
	];
	const legacyOnly = class {} as unknown as RecognizerClass;
	// Act
	const ready = await Promise.all(
		cases.map((item) => prepareLocalSpeech(item.recognizer)),
	);
	const legacy = await prepareLocalSpeech(legacyOnly);
	// Assert
	expect(ready, "Only available or installed language packs are used").toEqual([
		true,
		true,
		false,
		false,
		false,
	]);
	expect(legacy, "A browser without on-device checks is refused").toBe(false);
	expect(
		cases[1]?.recognizer.available,
		"Availability is checked for local US English",
	).toHaveBeenCalledWith({ langs: ["en-US"], processLocally: true });
	expect(
		cases[3]?.recognizer.install,
		"An unavailable language is not installed",
	).not.toHaveBeenCalled();
});

test("a heard phrase is returned from a local single-phrase session", () => {
	// Arrange
	const { recognizer, sessions } = fakeRecognizer({});
	const outcomes: ListenOutcome[] = [];
	// Act
	const stop = listenOnce(recognizer, (outcome) => outcomes.push(outcome));
	const session = sessions[0];
	session?.onresult?.({
		results: [[{ transcript: "  Set a timer for 5 minutes " }]],
	});
	stop();
	// Assert
	expect(session, "The session asks for one final local phrase").toMatchObject({
		lang: "en-US",
		interimResults: false,
		maxAlternatives: 1,
		continuous: false,
		processLocally: true,
	});
	expect(outcomes, "The trimmed transcript is reported once").toEqual([
		{ kind: "heard", transcript: "Set a timer for 5 minutes" },
	]);
});

test("permission errors, silence, discards and start failures are reported safely", () => {
	// Arrange
	const denied = fakeRecognizer({});
	const silent = fakeRecognizer({});
	const discarded = fakeRecognizer({});
	const broken = fakeRecognizer({ startError: true });
	const outcomes: ListenOutcome[][] = [[], [], [], []];
	// Act
	listenOnce(denied.recognizer, (outcome) => outcomes[0]?.push(outcome));
	denied.sessions[0]?.onerror?.({ error: "not-allowed" });
	denied.sessions[0]?.onend?.();
	const stopSilent = listenOnce(silent.recognizer, (outcome) =>
		outcomes[1]?.push(outcome),
	);
	silent.sessions[0]?.onerror?.({ error: "no-speech" });
	silent.sessions[0]?.onresult?.({ results: [[{ transcript: "   " }]] });
	stopSilent();
	const discard = listenOnce(discarded.recognizer, (outcome) =>
		outcomes[2]?.push(outcome),
	);
	discard(true);
	const stopBroken = listenOnce(broken.recognizer, (outcome) =>
		outcomes[3]?.push(outcome),
	);
	stopBroken();
	// Assert
	expect(outcomes, "Each session reports at most one safe outcome").toEqual([
		[{ kind: "denied" }],
		[{ kind: "unheard" }],
		[],
		[{ kind: "denied" }],
	]);
	expect(
		(discarded.sessions[0] as unknown as { calls: string[] }).calls,
		"Discarding aborts the session",
	).toEqual(["start", "abort"]);
});

test("a service permission error is treated as denied and listening stops after twelve seconds", () => {
	// Arrange
	vi.useFakeTimers();
	const { recognizer, sessions } = fakeRecognizer({});
	const outcomes: ListenOutcome[] = [];
	// Act
	listenOnce(recognizer, (outcome) => outcomes.push(outcome));
	sessions[0]?.onerror?.({ error: "service-not-allowed" });
	vi.advanceTimersByTime(11_999);
	const early = outcomes.length;
	vi.advanceTimersByTime(1);
	// Assert
	expect(early, "Listening continues until the limit").toBe(0);
	expect(outcomes, "The limit stops listening and reports the denial").toEqual([
		{ kind: "denied" },
	]);
});

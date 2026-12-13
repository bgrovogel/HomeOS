import * as v from "valibot";

const text = v.pipe(v.string(), v.nonEmpty());
const draftShape = v.object({
	name: text,
	person: text,
	day: v.pipe(v.string(), v.isoDate()),
	time: v.nullable(v.pipe(v.string(), v.regex(/^\d\d:\d\d(?::\d\d)?$/))),
	end: v.nullable(v.string()),
	repeat: text,
	until: v.nullable(v.string()),
	location: v.nullable(v.string()),
	notes: v.nullable(v.string()),
});
const replyShape = v.variant("kind", [
	v.object({
		kind: v.literal("timer"),
		seconds: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(86400)),
		name: v.nullish(text),
	}),
	v.object({
		kind: v.literal("groceries"),
		items: v.pipe(v.array(text), v.minLength(1)),
	}),
	v.object({
		kind: v.literal("review"),
		action: v.picklist(["create", "move"]),
		id: v.nullish(text),
		tag: v.nullish(text),
		draft: draftShape,
	}),
	v.object({ kind: v.literal("message"), message: text }),
]);
const timerShape = v.array(
	v.object({
		id: text,
		name: text,
		end: v.number(),
		paused: v.optional(v.pipe(v.number(), v.minValue(1))),
		rang: v.optional(v.boolean()),
	}),
);

/** The server's interpretation of one command. */
export type CommandReply = v.InferOutput<typeof replyShape>;
/** An appointment proposed by a command and shown for review. */
export type CommandDraft = v.InferOutput<typeof draftShape>;
/** A browser timer stored as an absolute deadline so it survives reloads. */
export type HouseholdTimer = Readonly<v.InferOutput<typeof timerShape>[number]>;

/** Validates a command reply from the API. Throws when the reply is malformed. */
export function parseReply(value: unknown): CommandReply {
	const reply = v.parse(replyShape, value);
	if (
		reply.kind === "review" &&
		reply.action === "move" &&
		!(reply.id && reply.tag)
	)
		throw new Error("A move review needs the appointment and its version.");
	return reply;
}

/** Spoken grocery additions wait for the family to check the transcript, as in the legacy dashboard. */
export function needsTranscriptCheck(transcript: string) {
	return (
		/^(?:add|put) /i.test(transcript) &&
		/\b(?:list|groceries)\b/i.test(transcript)
	);
}

/** Reads saved timers and ignores storage that is missing or malformed. */
export function loadTimers(saved: string | null): HouseholdTimer[] {
	try {
		const result = v.safeParse(timerShape, JSON.parse(saved ?? "[]"));
		return result.success ? result.output : [];
	} catch {
		return [];
	}
}

/** Starts a timer. Unnamed timers are numbered like the legacy dashboard. */
export function startTimer(
	timers: readonly HouseholdTimer[],
	seconds: number,
	name: string | null | undefined,
	now: number,
	identifier: string,
): HouseholdTimer[] {
	return [
		...timers,
		{
			id: identifier,
			name: name || `Timer ${timers.length + 1}`,
			end: now + seconds * 1000,
		},
	];
}

/** Shows the remaining time as hours, minutes and seconds, or Done when it has finished. */
export function formatRemaining(timer: HouseholdTimer, now: number) {
	const seconds = Math.ceil((timer.paused ?? timer.end - now) / 1000);
	if (seconds <= 0) return "Done";
	return [
		Math.floor(seconds / 3600),
		Math.floor(seconds / 60) % 60,
		seconds % 60,
	]
		.map((part) => String(part).padStart(2, "0"))
		.join(":");
}

/** Pauses a running timer or resumes a paused one from the time it had left. */
export function togglePause(
	timer: HouseholdTimer,
	now: number,
): HouseholdTimer {
	if (timer.paused) {
		const { paused, ...running } = timer;
		return { ...running, end: now + paused };
	}
	return { ...timer, paused: Math.max(1, timer.end - now) };
}

/** True while a timer can still be paused or resumed. */
export function canPause(timer: HouseholdTimer, now: number) {
	return Boolean(timer.paused) || timer.end > now;
}

/** Marks finished timers as rung and reports whether a new chime is due. */
export function ringFinished(timers: readonly HouseholdTimer[], now: number) {
	const finished = timers.filter((timer) => !timer.paused && timer.end <= now);
	const chime = finished.some((timer) => !timer.rang);
	return {
		chime,
		ringing: finished.length > 0,
		timers: chime
			? timers.map((timer) =>
					finished.includes(timer) ? { ...timer, rang: true } : timer,
				)
			: [...timers],
	};
}

/** The running timer that finishes first, shown on the header button. */
export function nextTimer(timers: readonly HouseholdTimer[]) {
	return timers
		.filter((timer) => !timer.paused)
		.sort((left, right) => left.end - right.end)[0];
}

/** Owner choices for a reviewed appointment, with Family first and no duplicates. */
export function ownerChoices(owners: readonly string[], person: string) {
	return [...new Set(["Family", ...owners, person])];
}

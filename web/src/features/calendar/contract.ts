import * as v from "valibot";

const day = v.pipe(
	v.string(),
	v.isoDate(),
	v.check((value) => {
		const date = new Date(value);
		return (
			Number.isFinite(date.getTime()) &&
			date.getUTCFullYear() > 0 &&
			date.toISOString().slice(0, 10) === value
		);
	}),
);
export const range = v.pipe(
	v.strictObject({ start: day, end: day }),
	v.check((value) => value.start <= value.end),
);
export function parseRange(input: unknown) {
	return v.parse(range, input);
}
export function formatDay(day: string) {
	return new Intl.DateTimeFormat("en-US", {
		dateStyle: "medium",
		timeZone: "UTC",
	}).format(new Date(day));
}

const label = v.pipe(v.string(), v.nonEmpty());
const agendaItem = v.strictObject({
	id: label,
	name: label,
	person: label,
	time: v.nullable(
		v.pipe(v.string(), v.regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$/)),
	),
	occurrence: day,
	readOnly: v.boolean(),
	calendarId: v.optional(v.nullable(v.pipe(v.string(), v.uuid()))),
	categories: v.optional(v.array(v.pipe(v.string(), v.nonEmpty()))),
});
export function parseAgenda(input: unknown) {
	return v.parse(v.array(agendaItem), input);
}

export const frequencies = [
	"None",
	"Daily",
	"Weekdays",
	"Weekly",
	"Monthly",
] as const;
const clock = v.nullable(
	v.pipe(v.string(), v.regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]:00$/)),
);
const draftSchema = v.strictObject({
	name: label,
	person: label,
	day,
	time: clock,
	end: clock,
	repeat: v.picklist(frequencies),
	until: v.nullable(day),
	location: v.nullable(v.string()),
	notes: v.nullable(v.string()),
	category: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(60)))),
});
export type Draft = v.InferOutput<typeof draftSchema>;
export function parseDraft(input: unknown) {
	return v.parse(draftSchema, input);
}

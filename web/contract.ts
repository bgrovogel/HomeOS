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
});
export function parseAgenda(input: unknown) {
	return v.parse(v.array(agendaItem), input);
}

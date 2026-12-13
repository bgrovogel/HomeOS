import { z } from "zod";
export const range = z
	.strictObject({ start: z.iso.date(), end: z.iso.date() })
	.refine((value) => value.start <= value.end);
export function formatDay(day: string) {
	return new Intl.DateTimeFormat("en-US", {
		dateStyle: "medium",
		timeZone: "UTC",
	}).format(new Date(day));
}

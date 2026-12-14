export type Period = "day" | "week" | "month";
type Selection = { mode: Period; day: string };

// Local calendar labels have no offset. Use UTC fields throughout to avoid DST drift.
function iso(date: Date) {
	return date.toISOString().slice(0, 10);
}
export function move({ day, mode }: Selection, step: -1 | 1) {
	const date = new Date(day);
	if (mode === "month") {
		const desired = date.getUTCDate();
		date.setUTCMonth(date.getUTCMonth() + step + 1, 0);
		date.setUTCDate(Math.min(desired, date.getUTCDate()));
	} else {
		date.setUTCDate(date.getUTCDate() + step * (mode === "week" ? 7 : 1));
	}
	return iso(date);
}
export function visibleDays(
	{ day, mode }: Selection,
	monday: boolean,
): string[] {
	if (mode === "day") return [day];
	const date = new Date(day);
	if (mode === "month") date.setUTCDate(1);
	const offset = (date.getUTCDay() - Number(monday) + 7) % 7;
	date.setUTCDate(date.getUTCDate() - offset);
	return Array.from({ length: mode === "week" ? 7 : 42 }, () => {
		const label = iso(date);
		date.setUTCDate(date.getUTCDate() + 1);
		return label;
	});
}

/** Person colour slots supported by the Soft Violet tokens. */
export type PersonSlot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** Clamps a requested person slot onto the documented 1 to 8 range. */
export function personSlot(value: number): PersonSlot {
	if (value >= 1 && value <= 8 && Number.isInteger(value))
		return value as PersonSlot;
	return 1;
}

/** Maps a profile name onto a person colour slot from 1 to 8. */
export function personSlotFor(
	name: string,
	owners: readonly string[],
): PersonSlot {
	if (name === "Family") return 5;
	const index = owners.filter((owner) => owner !== "Family").indexOf(name);
	if (index < 0) return 1;
	return personSlot((index % 8) + 1);
}

/** Builds avatar initials from a display label without assuming a household name. */
export function initialsFor(label: string): string {
	const parts = label
		.trim()
		.split(/\s+/)
		.filter((part) => part.length > 0);
	const first = parts[0];
	const second = parts[1];
	if (!first) return "?";
	if (!second) return first.slice(0, 1).toUpperCase();
	return `${first.slice(0, 1)}${second.slice(0, 1)}`.toUpperCase();
}

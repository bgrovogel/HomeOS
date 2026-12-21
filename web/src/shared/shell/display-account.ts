/** Browser storage key for the profile currently using this display. */
export const ACTIVE_PROFILE_KEY = "homeos.preview.activeProfile.v1";

/** Minimal storage surface used by the display account helpers. */
export type AccountStorage = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
};

/** Maps a profile name onto a person colour slot from 1 to 8. */
export function slotForProfile(
	name: string,
	owners: readonly string[],
): 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 {
	if (name === "Family") return 5;
	const index = owners.filter((owner) => owner !== "Family").indexOf(name);
	if (index < 0) return 1;
	return ((index % 8) + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
}

/** Reads the saved profile when it is still in the household list. */
export function readActiveProfile(
	storage: AccountStorage,
	owners: readonly string[],
): string {
	const saved = storage.getItem(ACTIVE_PROFILE_KEY);
	const choices = profileChoices(owners);
	if (saved && choices.includes(saved)) return saved;
	return choices[0] ?? "Family";
}

/** Saves the profile currently using this display. */
export function writeActiveProfile(storage: AccountStorage, name: string) {
	storage.setItem(ACTIVE_PROFILE_KEY, name);
}

/** Household profiles available on this display, with Family last. */
export function profileChoices(owners: readonly string[]): string[] {
	const names = owners.filter((owner) => owner !== "Family");
	return [...names, "Family"];
}

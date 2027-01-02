import type { parseAgenda } from "./contract";
import type { Feeds } from "./subscriptions";

type Event = ReturnType<typeof parseAgenda>[number];

/** Distinguishes editable events, the offline household file, and each private subscription. */
export function sourceKey(event: Event) {
	return event.readOnly ? (event.calendarId ?? "file") : "local";
}

/** Use the same numbering on the picker and the button that unlinks a calendar. */
export function subscriptionLabels(feeds: Feeds) {
	const counts = new Map<string, number>();
	const labels = new Map<string, string>();
	for (const feed of feeds) {
		if (!feed.id) continue;
		const name = [feed.provider || "Calendar", feed.owner].join(" · ");
		const number = (counts.get(name) ?? 0) + 1;
		counts.set(name, number);
		labels.set(feed.id, number === 1 ? name : [name, number].join(" · "));
	}
	return labels;
}

/** Labels stay recognizable even when several calendars have the same service and owner. */
export function sourceOptions(feeds: Feeds, events: Event[], selected: string) {
	const options = new Map([["local", "HomeOS"]]);
	if (
		feeds.some((feed) => !feed.id) ||
		events.some((event) => sourceKey(event) === "file")
	)
		options.set("file", "Household feed");
	for (const [key, label] of subscriptionLabels(feeds)) options.set(key, label);
	for (const event of events) {
		const key = sourceKey(event);
		if (!options.has(key)) options.set(key, `Linked calendar ${options.size}`);
	}
	if (selected && !options.has(selected))
		options.set(selected, "Unavailable calendar");
	return options;
}

/** Prefix actual labels so an imported label cannot collide with a built-in filter. */
export function categoryKey(label: string) {
	return `tag:${label.trim().toLowerCase()}`;
}

/** Preserve the selected category when a different period has no matches. */
export function categoryOptions(events: Event[], selected: string) {
	const labels = new Map<string, string>();
	for (const event of events) {
		for (const label of event.categories ?? []) {
			const key = categoryKey(label);
			if (!labels.has(key)) labels.set(key, label);
		}
	}
	if (selected.startsWith("tag:") && !labels.has(selected))
		labels.set(selected, selected.slice(4));
	return [...labels].sort(([, left], [, right]) => left.localeCompare(right));
}

/** A feed can assign several categories to one event. */
export function hasCategory(event: Event, selected: string) {
	if (!selected) return true;
	if (selected === "none") return !event.categories?.length;
	return (
		event.categories?.some((label) => categoryKey(label) === selected) ?? false
	);
}

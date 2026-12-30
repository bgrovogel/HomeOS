import {
	DestroyRef,
	effect,
	inject,
	type Signal,
	signal,
	untracked,
	type WritableSignal,
} from "@angular/core";

const interval = 10_000;

/** Runs every ten seconds while the page is visible, on return to the screen and on reconnect. */
export function whileVisible(run: () => void) {
	const tick = () => {
		if (!document.hidden) run();
	};
	const timer = setInterval(tick, interval);
	document.addEventListener("visibilitychange", tick);
	window.addEventListener("online", tick);
	inject(DestroyRef).onDestroy(() => {
		clearInterval(timer);
		document.removeEventListener("visibilitychange", tick);
		window.removeEventListener("online", tick);
	});
}

/** The household's local date, or the sample leap day in Development. */
export function householdDay(sample: boolean): Signal<string> {
	const read = () =>
		sample ? "2028-02-29" : new Intl.DateTimeFormat("sv-SE").format(new Date());
	const day = signal(read());
	whileVisible(() => day.set(read()));
	return day.asReadonly();
}

/** Moves the selections still on today when the day changes; a day chosen on purpose stays. */
export function followToday(
	today: Signal<string>,
	...selections: WritableSignal<string>[]
) {
	let previous = today();
	effect(() => {
		const next = today();
		untracked(() => {
			for (const selection of selections)
				if (selection() === previous) selection.set(next);
		});
		previous = next;
	});
}

import { computed, signal } from "@angular/core";

/** A successful read includes an empty response. Only a previous success can be stale. */
export type ReadPhase = "loading" | "ready" | "unavailable" | "stale";

/** Tracks read health separately from the actual data and any write errors. */
export class ReadState {
	/** Background retries leave the last state on screen until the request settles. */
	readonly phase = signal<ReadPhase>("loading");
	/** Only a successful read for this selection can support an empty state. */
	readonly hasResult = computed(
		() => this.phase() === "ready" || this.phase() === "stale",
	);

	/** Start over for a new selection, without carrying data from a different day or profile. */
	reset() {
		this.phase.set("loading");
	}

	/** Mark even an unchanged result as fresh again. */
	succeed() {
		this.phase.set("ready");
	}

	/** Keep old results available, but flag them until the next successful read. */
	fail() {
		this.phase.update((phase) =>
			phase === "ready" || phase === "stale" ? "stale" : "unavailable",
		);
	}
}

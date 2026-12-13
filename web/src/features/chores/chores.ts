import { Component, computed, effect, inject, signal } from "@angular/core";
import * as v from "valibot";
import { hosting, profileOwners } from "../../core/hosting";

const occurrences = v.array(
	v.strictObject({
		id: v.pipe(v.string(), v.nonEmpty()),
		name: v.pipe(v.string(), v.nonEmpty()),
		person: v.pipe(v.string(), v.nonEmpty()),
		points: v.pipe(v.number(), v.integer()),
		completed: v.boolean(),
	}),
);

@Component({
	selector: "homeos-chores",
	templateUrl: "./chores.html",
	styleUrl: "./chores.css",
})
export class Chores {
	protected readonly day = signal(
		inject(hosting)?.profile === "Development"
			? "2028-02-29"
			: new Intl.DateTimeFormat("sv-SE").format(new Date()),
	);
	private readonly profileNames = inject(profileOwners);
	protected readonly owners = computed(() => [
		"Everyone",
		"Family",
		...this.profileNames(),
	]);
	protected readonly owner = signal("Everyone");
	protected readonly items = signal<v.InferOutput<typeof occurrences>>([]);
	protected readonly loading = signal(true);
	protected readonly error = signal(false);
	private readonly version = signal(0);

	constructor() {
		effect((cleanup) => {
			this.version();
			const query = new URLSearchParams({
				day: this.day(),
				owner: this.owner(),
			});
			const controller = new AbortController();
			cleanup(() => controller.abort());
			void this.load(query, controller.signal);
		});
	}

	protected chooseDay(value: string) {
		if (/^\d{4}-\d{2}-\d{2}$/.test(value)) this.day.set(value);
	}

	protected retry() {
		this.version.update((current) => current + 1);
	}

	private async load(query: URLSearchParams, signal: AbortSignal) {
		this.loading.set(true);
		this.error.set(false);
		this.items.set([]);
		try {
			const response = await fetch(`/api/v1/household/chores/agenda?${query}`, {
				cache: "no-store",
				signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
			});
			if (!response.ok) throw new Error();
			const items = v.parse(occurrences, await response.json());
			if (!signal.aborted) this.items.set(items);
		} catch {
			if (!signal.aborted) this.error.set(true);
		} finally {
			if (!signal.aborted) this.loading.set(false);
		}
	}
}

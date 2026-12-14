import {
	Component,
	computed,
	DestroyRef,
	effect,
	inject,
	signal,
} from "@angular/core";
import * as v from "valibot";
import { hosting, profileOwners } from "../../core/hosting";
import { ChoreEditor } from "./chore-editor";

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
	imports: [ChoreEditor],
	templateUrl: "./chores.html",
	styleUrl: "./chores.css",
})
export class Chores {
	protected readonly today =
		inject(hosting)?.profile === "Development"
			? "2028-02-29"
			: new Intl.DateTimeFormat("sv-SE").format(new Date());
	protected readonly day = signal(this.today);
	protected readonly canComplete = computed(() => this.day() <= this.today);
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
	protected readonly managing = signal(false);
	protected readonly saving = signal<string | null>(null);
	protected readonly undoTarget = signal<string | null>(null);
	protected readonly completionError = signal("");
	private readonly lifecycle = new AbortController();
	private readonly version = signal(0);

	constructor() {
		inject(DestroyRef).onDestroy(() => this.lifecycle.abort());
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
		if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
			this.undoTarget.set(null);
			this.day.set(value);
		}
	}

	protected retry() {
		this.version.update((current) => current + 1);
	}

	protected complete(id: string) {
		return this.changeCompletion(id, false);
	}

	protected undo(id: string) {
		return this.changeCompletion(id, true);
	}

	private async changeCompletion(id: string, undo: boolean) {
		const day = this.day();
		if (this.saving() || (!undo && day > this.today)) return;
		this.saving.set(id);
		this.completionError.set("");
		try {
			const endpoint = `/api/v1/household/chores/${encodeURIComponent(id)}/complete`;
			const response = await fetch(
				undo ? `${endpoint}?${new URLSearchParams({ day })}` : endpoint,
				{
					method: undo ? "DELETE" : "POST",
					...(undo
						? {}
						: {
								headers: { "Content-Type": "application/json" },
								body: JSON.stringify({ day }),
							}),
					signal: AbortSignal.any([
						this.lifecycle.signal,
						AbortSignal.timeout(5000),
					]),
				},
			);
			if (response.status === 409) {
				this.completionError.set(
					"Undo the related reward redemption before removing these points.",
				);
				return;
			}
			if (!response.ok) throw new Error();
			this.undoTarget.set(null);
			this.retry();
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.completionError.set(
					"Could not confirm the chore update. Try again.",
				);
		} finally {
			this.saving.set(null);
		}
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

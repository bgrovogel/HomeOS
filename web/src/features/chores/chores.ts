import {
	Component,
	computed,
	DestroyRef,
	effect,
	inject,
	signal,
	untracked,
} from "@angular/core";
import * as v from "valibot";
import { hosting, profileOwners } from "../../core/hosting";
import { followToday, householdDay, whileVisible } from "../../core/live";
import { Avatar } from "../../shared/ui/avatar";
import { Button } from "../../shared/ui/button";
import { Card } from "../../shared/ui/card";
import { Chip } from "../../shared/ui/chip";
import { Dialog } from "../../shared/ui/dialog";
import { Icon } from "../../shared/ui/icon";
import { personSlotFor } from "../../shared/ui/person";
import { StatusMessage } from "../../shared/ui/status-message";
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
const balanceShape = v.object({ balance: v.number() });
type Occurrence = v.InferOutput<typeof occurrences>[number];

@Component({
	selector: "homeos-chores",
	imports: [
		Avatar,
		Button,
		Card,
		Chip,
		ChoreEditor,
		Dialog,
		Icon,
		StatusMessage,
	],
	templateUrl: "./chores.html",
	styleUrl: "./chores.css",
})
export class Chores {
	protected readonly today = householdDay(
		inject(hosting)?.profile === "Development",
	);
	protected readonly day = signal(this.today());
	protected readonly canComplete = computed(() => this.day() <= this.today());
	private readonly profileNames = inject(profileOwners);
	protected readonly owners = computed(() => [
		"Everyone",
		"Family",
		...this.profileNames(),
	]);
	protected readonly owner = signal("Everyone");
	protected readonly items = signal<Occurrence[]>([]);
	protected readonly balances = signal<ReadonlyMap<string, number>>(new Map());
	protected readonly loading = signal(true);
	protected readonly error = signal(false);
	protected readonly managing = signal(false);
	protected readonly saving = signal<string | null>(null);
	protected readonly undoTarget = signal<string | null>(null);
	protected readonly completionError = signal("");
	protected readonly remaining = computed(
		() => this.items().filter((item) => !item.completed).length,
	);
	protected readonly earned = computed(() =>
		this.items()
			.filter((item) => item.completed)
			.reduce((total, item) => total + item.points, 0),
	);
	protected readonly groups = computed(() => {
		const order = ["Family", ...this.profileNames()];
		const grouped = new Map<string, Occurrence[]>();
		for (const item of this.items()) {
			const list = grouped.get(item.person) ?? [];
			list.push(item);
			grouped.set(item.person, list);
		}
		return [...grouped.entries()]
			.sort((left, right) => {
				const leftRank = order.indexOf(left[0]);
				const rightRank = order.indexOf(right[0]);
				return (
					(leftRank < 0 ? order.length : leftRank) -
					(rightRank < 0 ? order.length : rightRank)
				);
			})
			.map(([person, chores]) => ({
				person,
				chores,
				done: chores.filter((chore) => chore.completed).length,
				slot: personSlotFor(person, this.profileNames()),
				balance: this.balances().get(person) ?? 0,
			}));
	});
	private readonly lifecycle = new AbortController();
	private readonly version = signal(0);
	private shown = "";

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
		followToday(this.today, this.day);
		// A confirmation opened for one day must not act on another.
		effect(() => {
			this.day();
			untracked(() => this.undoTarget.set(null));
		});
		whileVisible(() => {
			if (!this.saving() && !untracked(this.loading)) this.retry();
		});
	}

	/** Person colour slot for a household profile, independent of the display name. */
	protected slotFor(person: string) {
		return personSlotFor(person, this.profileNames());
	}

	protected chooseDay(value: string) {
		if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
			this.undoTarget.set(null);
			this.day.set(value);
		}
	}

	/** A retry the person asked for shows that it is loading. */
	protected retryNow() {
		this.shown = "";
		this.retry();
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
		if (this.saving() || (!undo && day > this.today())) return;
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
		// A repeat of the day on screen refreshes in place, without blanking it.
		const key = query.toString();
		const repeat = this.shown === key;
		if (!repeat) {
			this.shown = "";
			this.loading.set(true);
			this.error.set(false);
			this.items.set([]);
		}
		try {
			const response = await fetch(`/api/v1/household/chores/agenda?${query}`, {
				cache: "no-store",
				signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
			});
			if (!response.ok) throw new Error();
			const items = v.parse(occurrences, await response.json());
			if (!signal.aborted) {
				this.shown = key;
				this.items.set(items);
				this.error.set(false);
			}
			await this.loadBalances(signal);
		} catch {
			if (signal.aborted) return;
			this.shown = key;
			if (!repeat) this.error.set(true);
		} finally {
			if (!signal.aborted) this.loading.set(false);
		}
	}

	private async loadBalances(signal: AbortSignal) {
		const owners = ["Family", ...this.profileNames()];
		const next = new Map(untracked(this.balances));
		await Promise.all(
			owners.map(async (owner) => {
				try {
					const response = await fetch(
						`/api/v1/household/rewards?${new URLSearchParams({ owner })}`,
						{
							cache: "no-store",
							signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
						},
					);
					if (!response.ok) return;
					next.set(owner, v.parse(balanceShape, await response.json()).balance);
				} catch {
					/* Keep the last known balance when a profile total cannot load. */
				}
			}),
		);
		if (!signal.aborted) this.balances.set(next);
	}
}

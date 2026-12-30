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
import { profileOwners } from "../../core/hosting";
import { whileVisible } from "../../core/live";
import { ReadState } from "../../core/read-state";
import { Avatar } from "../../shared/ui/avatar";
import { Button } from "../../shared/ui/button";
import { Card } from "../../shared/ui/card";
import { Chip } from "../../shared/ui/chip";
import { Dialog } from "../../shared/ui/dialog";
import { Field } from "../../shared/ui/field";
import { Icon } from "../../shared/ui/icon";
import { personSlotFor } from "../../shared/ui/person";
import { ReadNotice } from "../../shared/ui/read-notice";
import { StatusMessage } from "../../shared/ui/status-message";

const offerShape = v.object({
	id: v.string(),
	name: v.string(),
	points: v.number(),
});
const entryShape = v.object({
	id: v.nullable(v.string()),
	name: v.nullable(v.string()),
	points: v.number(),
	day: v.string(),
	job: v.nullable(v.string()),
});
const boardShape = v.object({
	balance: v.number(),
	rewards: v.array(offerShape),
	history: v.array(entryShape),
});
const endpoint = "/api/v1/household/rewards";
type Offer = v.InferOutput<typeof offerShape>;
type Entry = v.InferOutput<typeof entryShape>;
type Action = {
	kind: "redeem" | "remove" | "undo";
	name: string;
	path: string;
};

@Component({
	selector: "homeos-rewards",
	imports: [
		ReadNotice,
		Avatar,
		Button,
		Card,
		Chip,
		Dialog,
		Field,
		Icon,
		StatusMessage,
	],
	templateUrl: "./rewards.html",
	styleUrl: "./rewards.css",
})
export class Rewards {
	private readonly names = inject(profileOwners);
	protected readonly owners = computed(() => ["Family", ...this.names()]);
	protected readonly owner = signal("Family");
	protected readonly balances = signal<ReadonlyMap<string, number>>(new Map());
	protected readonly board = signal<v.InferOutput<typeof boardShape> | null>(
		null,
	);
	protected readonly read = new ReadState();
	protected readonly busy = signal(false);
	protected readonly draft = signal<Offer | null>(null);
	protected readonly action = signal<Action | null>(null);
	protected readonly error = signal("");
	private readonly revision = signal(0);
	private shown = "";
	private readonly lifecycle = new AbortController();

	constructor() {
		inject(DestroyRef).onDestroy(() => this.lifecycle.abort());
		effect((cleanup) => {
			this.revision();
			const owner = this.owner();
			const request = new AbortController();
			cleanup(() => request.abort());
			void this.load(owner, request.signal);
		});
		whileVisible(() => {
			if (!this.busy() && this.read.phase() !== "loading") this.retry();
		});
	}

	/** Person colour slot for a household profile, independent of the display name. */
	protected slotFor(person: string) {
		return personSlotFor(person, this.names());
	}

	protected switchOwner(owner: string) {
		this.cancel();
		this.owner.set(owner);
	}

	/** A retry the person asked for shows that it is loading. */
	protected retryNow() {
		if (!this.read.hasResult()) this.shown = "";
		this.retry();
	}

	protected retry() {
		this.revision.update((revision) => revision + 1);
	}

	protected edit(offer?: Offer) {
		this.cancel();
		this.draft.set(offer ?? { id: "", name: "", points: 25 });
	}

	protected choose(offer: Offer, kind: "redeem" | "remove") {
		this.cancel();
		const path = `${endpoint}/${encodeURIComponent(offer.id)}`;
		this.action.set({
			kind,
			name: offer.name,
			path: kind === "redeem" ? `${path}/redeem` : path,
		});
	}

	protected chooseUndo(entry: Entry) {
		if (!entry.id || !entry.name || (!entry.job && entry.points >= 0)) return;
		this.cancel();
		const path = entry.job
			? `/api/v1/household/chores/${encodeURIComponent(entry.job)}/complete?${new URLSearchParams({ day: entry.day })}`
			: `${endpoint}/history/${encodeURIComponent(entry.id)}`;
		this.action.set({ kind: "undo", name: entry.name, path });
	}

	protected cancel() {
		this.draft.set(null);
		this.action.set(null);
		this.error.set("");
	}

	protected save(form: HTMLFormElement, id: string) {
		const fields = new FormData(form);
		return this.write(
			id ? `${endpoint}/${encodeURIComponent(id)}` : endpoint,
			id ? "PUT" : "POST",
			{ name: fields.get("name"), points: Number(fields.get("points")) },
		);
	}

	protected confirm(action: Action) {
		if (action.kind === "redeem")
			return this.write(action.path, "POST", { person: this.owner() });
		return this.write(action.path, "DELETE");
	}

	private async write(path: string, method: string, data?: object) {
		if (this.busy()) return;
		this.busy.set(true);
		this.error.set("");
		try {
			const response = await fetch(path, {
				method,
				...(data
					? {
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify(data),
						}
					: {}),
				signal: AbortSignal.any([
					this.lifecycle.signal,
					AbortSignal.timeout(5000),
				]),
			});
			if (response.status === 409) {
				this.error.set(
					this.action()?.kind === "undo"
						? "Undo the related reward redemption before removing these points."
						: "This profile does not have enough points for that reward.",
				);
				return;
			}
			if (response.status === 400) {
				this.error.set(
					"Check the reward name, point cost, and selected profile.",
				);
				return;
			}
			if (!response.ok) throw new Error();
			this.cancel();
			this.retry();
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.error.set(
					"Could not confirm the change. Refresh Rewards to check.",
				);
		} finally {
			this.busy.set(false);
		}
	}

	private async load(owner: string, signal: AbortSignal) {
		// A repeat of the profile on screen refreshes in place, keeping any message.
		const repeat = this.shown === owner;
		if (!repeat) {
			this.shown = "";
			this.read.reset();
			this.error.set("");
			this.board.set(null);
		}
		try {
			const response = await fetch(
				`${endpoint}?${new URLSearchParams({ owner })}`,
				{
					cache: "no-store",
					signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
				},
			);
			if (!response.ok) throw new Error();
			const board = v.parse(boardShape, await response.json());
			if (!signal.aborted) {
				this.shown = owner;
				this.board.set(board);
				// Retain any previous warning until the profile totals are confirmed.
				if (untracked(this.read.phase) !== "stale") this.read.succeed();
			}
			await this.loadBalances(signal, owner, board.balance);
		} catch {
			if (signal.aborted) return;
			this.shown = owner;
			this.read.fail();
		}
	}

	private async loadBalances(
		signal: AbortSignal,
		selected: string,
		balance: number,
	) {
		const next = new Map(untracked(this.balances));
		next.set(selected, balance);
		let incomplete = false;
		await Promise.all(
			this.owners().map(async (owner) => {
				if (owner === selected) return;
				try {
					const response = await fetch(
						`${endpoint}?${new URLSearchParams({ owner })}`,
						{
							cache: "no-store",
							signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
						},
					);
					if (!response.ok) throw new Error();
					next.set(owner, v.parse(boardShape, await response.json()).balance);
				} catch {
					incomplete = true;
				}
			}),
		);
		if (signal.aborted) return;
		this.balances.set(next);
		if (incomplete) this.read.fail();
		else this.read.succeed();
	}
}

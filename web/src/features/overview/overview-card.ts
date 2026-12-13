import {
	Component,
	computed,
	effect,
	inject,
	input,
	signal,
} from "@angular/core";
import * as v from "valibot";
import { hosting } from "../../core/hosting";

const choresShape = v.array(
	v.object({ name: v.string(), completed: v.boolean() }),
);
const pointsShape = v.object({ balance: v.number() });

@Component({
	selector: "homeos-overview-card",
	templateUrl: "./overview-card.html",
})
export class OverviewCard {
	/** Chooses which household summary the card displays. */
	readonly kind = input.required<"chores" | "points">();
	private readonly sample = inject(hosting)?.profile === "Development";
	protected readonly title = computed(() =>
		this.kind() === "chores" ? "Chores today" : "Reward points",
	);
	protected readonly destination = computed(() =>
		this.kind() === "chores" ? "chores" : "rewards",
	);
	protected readonly summary = signal<{
		total: string;
		detail?: string;
	} | null>(null);
	protected readonly unavailable = signal(false);

	constructor() {
		effect((cleanup) => {
			const kind = this.kind();
			const request = new AbortController();
			cleanup(() => request.abort());
			void this.load(kind, request.signal);
		});
	}

	private async load(kind: "chores" | "points", signal: AbortSignal) {
		this.summary.set(null);
		this.unavailable.set(false);
		const day = this.sample
			? "2028-02-29"
			: new Intl.DateTimeFormat("sv-SE").format(new Date());
		const path =
			kind === "chores"
				? `/api/v1/household/chores/agenda?${new URLSearchParams({ day, owner: "Everyone" })}`
				: "/api/v1/household/rewards?owner=Family";
		try {
			const response = await fetch(path, {
				cache: "no-store",
				signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
			});
			if (!response.ok) throw new Error();
			const data: unknown = await response.json();
			if (!signal.aborted)
				this.summary.set(
					kind === "chores"
						? this.choreSummary(data)
						: this.pointsSummary(data),
				);
		} catch {
			if (!signal.aborted) this.unavailable.set(true);
		}
	}

	private choreSummary(data: unknown) {
		const chores = v.parse(choresShape, data);
		const done = chores.filter((chore) => chore.completed).length;
		const next = chores.find((chore) => !chore.completed);
		if (!chores.length) return { total: "No chores scheduled today" };
		return {
			total: `${done} of ${chores.length} done`,
			detail: next?.name ?? "All chores are done",
		};
	}

	private pointsSummary(data: unknown) {
		const { balance } = v.parse(pointsShape, data);
		return {
			total: `${balance} ${balance === 1 ? "point" : "points"}`,
			detail: "Family balance",
		};
	}
}

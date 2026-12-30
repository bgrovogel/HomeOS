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
import { householdDay, whileVisible } from "../../core/live";
import { ReadState } from "../../core/read-state";
import { Icon } from "../../shared/ui/icon";
import type { IconName } from "../../shared/ui/icon-catalog";
import { ReadNotice } from "../../shared/ui/read-notice";
import type { WidgetContent } from "../../shared/ui/widget-content";

const choresShape = v.array(
	v.object({ name: v.string(), completed: v.boolean() }),
);
const groceryShape = v.array(v.object({ name: v.string(), done: v.boolean() }));
const dinnerShape = v.object({
	meals: v.array(
		v.object({
			day: v.string(),
			name: v.string(),
			portions: v.nullable(v.number()),
		}),
	),
});
const cards = {
	chores: {
		title: "Chores today",
		destination: "chores",
		label: "Open chores",
	},
	points: {
		title: "Reward points",
		destination: "rewards",
		label: "Open rewards",
	},
	groceries: {
		title: "Groceries left",
		destination: "groceries",
		label: "Open groceries",
	},
	dinner: {
		title: "Tonight's dinner",
		destination: "meals",
		label: "Open meals",
	},
} as const;
type Card = keyof typeof cards;

const pointsShape = v.object({ balance: v.number() });

@Component({
	imports: [ReadNotice, Icon],
	selector: "homeos-overview-card",
	templateUrl: "./overview-card.html",
	styleUrl: "./overview-card.css",
})
export class OverviewCard {
	/** Optional display preferences for the Overview instance. */
	readonly widget = input<WidgetContent>();
	/** Chooses which household summary the card displays. */
	readonly kind = input.required<Card>();
	private readonly today = householdDay(
		inject(hosting)?.profile === "Development",
	);
	private readonly version = signal(0);
	private shown = "";
	protected readonly card = computed(() => cards[this.kind()]);
	protected readonly icon = computed((): IconName => {
		if (this.kind() === "chores") return "star";
		if (this.kind() === "points") return "gift";
		if (this.kind() === "dinner") return "chef-hat";
		return "shopping-basket";
	});
	protected readonly summary = signal<{
		total: string;
		detail?: string;
	} | null>(null);
	protected readonly read = new ReadState();

	protected retry() {
		if (!this.summary()) this.read.reset();
		this.version.update((current) => current + 1);
	}

	constructor() {
		effect((cleanup) => {
			this.version();
			const kind = this.kind();
			const day = this.today();
			const request = new AbortController();
			cleanup(() => request.abort());
			void this.load(kind, day, request.signal);
		});
		whileVisible(() => this.version.update((current) => current + 1));
	}

	private async load(kind: Card, day: string, signal: AbortSignal) {
		// A refresh of a card already showing keeps its figures until new ones arrive.
		const key = `${kind} ${day}`;
		const repeat = this.shown === key;
		if (!repeat) {
			this.shown = "";
			this.summary.set(null);
			this.read.reset();
		}
		try {
			const response = await fetch(this.summaryPath(kind, day), {
				cache: "no-store",
				signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
			});
			if (!response.ok) throw new Error();
			const data: unknown = await response.json();
			if (!signal.aborted) {
				this.shown = key;
				this.summary.set(this.summarize(kind, data, day));
				this.read.succeed();
			}
		} catch {
			if (signal.aborted) return;
			this.shown = key;
			this.read.fail();
		}
	}

	private summaryPath(kind: Card, day: string) {
		if (kind === "chores")
			return `/api/v1/household/chores/agenda?${new URLSearchParams({ day, owner: "Everyone" })}`;
		if (kind === "points") return "/api/v1/household/rewards?owner=Family";
		if (kind === "dinner") return "/api/v1/household/cookbook";
		return "/api/v1/household/groceries";
	}

	private summarize(kind: Card, data: unknown, day: string) {
		if (kind === "chores") return this.choreSummary(data);
		if (kind === "points") return this.pointsSummary(data);
		if (kind === "dinner") return this.dinnerSummary(data, day);
		const open = v.parse(groceryShape, data).filter((item) => !item.done);
		return {
			total: `${open.length} left to buy`,
			detail: open[0]?.name ?? "Shopping list clear",
		};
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

	private dinnerSummary(data: unknown, day: string) {
		const meal = v
			.parse(dinnerShape, data)
			.meals.find((item) => item.day === day);
		if (!meal) return { total: "Nothing planned", detail: "Plan a dinner" };
		return {
			total: meal.name,
			detail: meal.portions ? `Serves ${meal.portions}` : "Saved dinner",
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

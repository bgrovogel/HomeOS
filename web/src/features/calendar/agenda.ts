import {
	Component,
	computed,
	ElementRef,
	effect,
	inject,
	input,
	linkedSignal,
	output,
	signal,
	viewChild,
} from "@angular/core";
import * as v from "valibot";
import { hosting, profileOwners } from "../../core/hosting";
import { followToday, householdDay, whileVisible } from "../../core/live";
import { ReadState } from "../../core/read-state";
import { Avatar } from "../../shared/ui/avatar";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import { Icon } from "../../shared/ui/icon";
import { personSlotFor } from "../../shared/ui/person";
import { ReadNotice } from "../../shared/ui/read-notice";
import type { WidgetContent } from "../../shared/ui/widget-content";
import {
	browserPreferences,
	type WidgetPreferences,
} from "../../shared/ui/widget-preferences";
import { move, type Period, visibleDays } from "./calendar";
import { parseAgenda } from "./contract";
import { Editor } from "./editor";
import {
	categoryOptions,
	hasCategory,
	sourceKey,
	sourceOptions,
} from "./event-filters";
import { type Feeds, feedList, Subscriptions } from "./subscriptions";

const periods = ["day", "week", "month"] as const;

function preferences(key: string, storage: WidgetPreferences) {
	const defaults = { mode: "week" as Period, monday: false, owner: "Everyone" };
	try {
		const saved = JSON.parse(storage.getItem(key) ?? "null");
		if (
			periods.includes(saved?.mode) &&
			typeof saved.owner === "string" &&
			saved.owner.length > 0 &&
			saved.owner.length <= 80 &&
			typeof saved.monday === "boolean"
		) {
			return {
				mode: saved.mode as Period,
				owner: String(saved.owner),
				monday: Boolean(saved.monday),
			};
		}
	} catch {
		/* A kiosk can disable storage. */
	}
	return defaults;
}

@Component({
	imports: [Field, Icon, ReadNotice, Avatar, Button, Editor, Subscriptions],
	selector: "homeos-calendar",
	templateUrl: "./agenda.html",
	styleUrl: "./agenda.css",
})
export class Agenda {
	/** Optional display preferences for the Overview instance. */
	readonly widget = input<WidgetContent>();
	/** Suffix for identifiers when a display contains multiple instances. */
	readonly suffix = input("");
	/** Optional preferences isolated to this dashboard and widget copy. */
	readonly preferences = input<WidgetPreferences>();

	/** Promotes the calendar heading when it is the only dashboard panel shown. */
	readonly primaryHeading = input(false);
	/** Reloads the visible dates when another feature saves an appointment. */
	readonly refresh = input(0);
	/** Refresh sibling calendars after a successful event or subscription edit. */
	readonly eventsChanged = output<void>();
	protected readonly periods = periods;
	protected readonly demo = inject(hosting)?.profile === "Development";
	private readonly key = this.demo
		? "homeos.preview.calendar.v1"
		: "homeos.local.calendar.v1";
	protected readonly feeds = signal<Feeds>([]);
	protected readonly owners = computed(() => [
		...new Set([
			"Everyone",
			...this.people(),
			...this.feeds()
				.filter((feed) => feed.id)
				.map((feed) => feed.owner),
		]),
	]);
	private readonly people = inject(profileOwners);
	protected readonly settings = linkedSignal(() =>
		preferences(this.key, this.preferences() ?? browserPreferences),
	);
	/** The household's current local date, or the sample leap day in Development. */
	protected readonly today = householdDay(this.demo);
	protected readonly day = signal(this.today());
	protected readonly entries = signal<ReturnType<typeof parseAgenda>>([]);
	protected readonly search = signal("");
	protected readonly calendarId = signal("");
	protected readonly category = signal("");
	protected readonly sources = computed(() =>
		sourceOptions(this.feeds(), this.entries(), this.calendarId()),
	);
	protected readonly categories = computed(() =>
		categoryOptions(this.entries(), this.category()),
	);
	protected readonly rangeLabel = computed(() => {
		const days = this.dates();
		const start = new Date(days[0] ?? this.day());
		const end = new Date(days.at(-1) ?? this.day());
		if (this.settings().mode === "month")
			return this.monthYear.format(new Date(this.day()));
		return this.rangeFormat.formatRange(start, end);
	});
	private readonly monthYear = new Intl.DateTimeFormat("en-US", {
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});
	private readonly rangeFormat = new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
		timeZone: "UTC",
	});
	protected readonly eventType = signal("all");
	private readonly query = computed(() => this.search().trim().toLowerCase());
	protected readonly filtering = computed(
		() =>
			!!this.query() ||
			this.eventType() !== "all" ||
			!!this.calendarId() ||
			!!this.category(),
	);
	protected readonly matches = computed(() => {
		const query = this.query();
		const type = this.eventType();
		const source = this.calendarId();
		const category = this.category();
		if (!this.filtering()) return this.entries();
		return this.entries().filter((event) => {
			const timing = event.time === null ? "all-day" : "timed";
			return (
				(!source || sourceKey(event) === source) &&
				hasCategory(event, category) &&
				(type === "all" || type === timing) &&
				event.name.toLowerCase().includes(query)
			);
		});
	});
	protected clearFilters(field: HTMLInputElement) {
		this.search.set("");
		this.eventType.set("all");
		this.calendarId.set("");
		this.category.set("");
		field.focus();
	}
	protected readonly grouped = computed(() =>
		this.matches().reduce((groups, item) => {
			const day = groups.get(item.occurrence) ?? [];
			day.push(item);
			groups.set(item.occurrence, day);
			return groups;
		}, new Map<string, ReturnType<typeof parseAgenda>>()),
	);
	protected readonly feedWarning = signal("");
	protected readonly read = new ReadState();
	private readonly formatter = new Intl.DateTimeFormat("en-US", {
		weekday: "short",
		year: "numeric",
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	});
	protected formatDay(day: string) {
		return this.formatter.format(new Date(day));
	}
	private readonly weekday = new Intl.DateTimeFormat("en-US", {
		weekday: "short",
		timeZone: "UTC",
	});
	private readonly month = new Intl.DateTimeFormat("en-US", {
		month: "short",
		timeZone: "UTC",
	});
	protected dateHeading(day: string) {
		const date = new Date(day);
		return {
			weekday: this.weekday.format(date),
			number: date.getUTCDate(),
			month: this.month.format(date),
		};
	}
	protected readonly dates = computed(() =>
		visibleDays(
			{ day: this.day(), mode: this.settings().mode },
			this.settings().monday,
		),
	);
	protected readonly reload = signal(0);
	private shown = "";
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

	constructor() {
		whileVisible(() => {
			// The overview keeps a hidden calendar mounted; it need not poll.
			if (this.host.nativeElement.closest("[hidden]")) return;
			this.reload.update((version) => version + 1);
		});
		followToday(this.today, this.day);
		effect(() => {
			const settings = this.settings();
			try {
				(this.preferences() ?? browserPreferences).setItem(
					this.key,
					JSON.stringify(settings),
				);
			} catch {
				/* Session-only preferences. */
			}
		});
		effect((cleanup) => {
			this.reload();
			this.refresh();
			this.people();
			const dates = this.dates();
			const controller = new AbortController();
			cleanup(() => controller.abort());
			const query = new URLSearchParams({
				day: dates[0] ?? this.day(),
				days: String(dates.length),
				owner: this.settings().owner,
			});
			void this.load(query, controller.signal);
			void this.checkFeeds(controller.signal);
		});
	}
	/** A retry the person asked for shows that it is loading. */
	protected retryNow() {
		if (!this.read.hasResult()) this.shown = "";
		this.reload.update((version) => version + 1);
	}
	protected update(change: Partial<ReturnType<typeof preferences>>) {
		this.settings.update((current) => ({ ...current, ...change }));
	}
	/** Person colour slot for a household profile, independent of the display name. */
	protected slotFor(person: string) {
		return personSlotFor(person, this.people());
	}
	private readonly dateInput =
		viewChild.required<ElementRef<HTMLInputElement>>("date");
	protected select(value: string) {
		if (
			/^\d{4}-\d{2}-\d{2}$/.test(value) &&
			value >= "0002-01-01" &&
			value <= "9998-12-31"
		)
			this.day.set(value);
		// Native edits can round-trip to the previous signal value before Angular renders.
		this.dateInput().nativeElement.value = this.day();
	}
	protected shift(step: -1 | 1) {
		this.select(move({ day: this.day(), mode: this.settings().mode }, step));
	}
	private async checkFeeds(signal: AbortSignal) {
		try {
			const response = await fetch("/api/v1/calendar/feeds", {
				signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
			});
			if (!response.ok) throw new Error();
			const feeds = v.parse(feedList, await response.json());
			if (signal.aborted) return;
			this.feeds.set(feeds);
			const selected = this.calendarId();
			if (
				selected &&
				selected !== "local" &&
				selected !== "file" &&
				!feeds.some((feed) => feed.id === selected)
			)
				this.calendarId.set("");
			if (!this.owners().includes(this.settings().owner))
				this.update({ owner: "Everyone" });
			this.feedWarning.set(
				feeds
					.filter((feed) => feed.stale)
					.map((feed) => `${feed.owner} calendar may be out of date.`)
					.join(" "),
			);
		} catch {
			if (!signal.aborted)
				this.feedWarning.set("Calendar refresh status unavailable.");
		}
	}
	private async load(query: URLSearchParams, signal: AbortSignal) {
		// A repeat of the period on screen refreshes in place, without blanking it.
		const repeat = this.shown === query.toString();
		if (!repeat) {
			this.shown = "";
			this.read.reset();
			this.entries.set([]);
		}
		try {
			const response = await fetch(`/api/v1/calendar/agenda?${query}`, {
				signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
			});
			if (!response.ok) throw new Error();
			const result = parseAgenda(await response.json());
			if (signal.aborted) return;
			this.shown = query.toString();
			this.read.succeed();
			this.entries.set(result);
		} catch {
			if (signal.aborted) return;
			this.shown = query.toString();
			this.read.fail();
		}
	}
}

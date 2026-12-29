import {
	Component,
	computed,
	DestroyRef,
	type ElementRef,
	inject,
	output,
	signal,
	viewChild,
} from "@angular/core";
import { profileOwners } from "../../core/hosting";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import {
	type CommandReply,
	canPause,
	formatRemaining,
	type HouseholdTimer,
	loadTimers,
	nextTimer,
	ownerChoices,
	parseReply,
	ringFinished,
	startTimer,
	togglePause,
} from "./command-model";
import {
	findRecognizer,
	type ListenOutcome,
	listenOnce,
	prepareLocalSpeech,
} from "./speech";

const timerKey = "homeos.timers.v1";
const examples = [
	"Set a timer for 10 minutes",
	"Add milk and eggs to my grocery list",
	"Schedule soccer tomorrow at 5 PM",
	"Move soccer to Friday at 6 PM",
];
type Review = Extract<CommandReply, { kind: "review" }>;

@Component({
	imports: [Button, Field],
	selector: "homeos-assistant",
	templateUrl: "./assistant.html",
	styleUrl: "./assistant.css",
})
export class Assistant {
	/** Emits after a reviewed appointment is saved so the calendar can refresh. */
	readonly calendarChanged = output<void>();
	protected readonly examples = examples;
	protected readonly status = signal("");
	protected readonly busy = signal(false);
	protected readonly listening = signal(false);
	protected readonly review = signal<Review | null>(null);
	protected readonly now = signal(Date.now());
	protected readonly timers = signal<HouseholdTimer[]>(this.readTimers());
	protected readonly ringing = signal(false);
	protected readonly speechSupported = findRecognizer(globalThis) !== null;
	protected readonly owners = computed(() =>
		ownerChoices(this.people(), this.review()?.draft.person ?? "Family"),
	);
	protected readonly headline = computed(() => {
		const first = nextTimer(this.timers());
		return first
			? `${first.name} · ${formatRemaining(first, this.now())}`
			: "Timers paused";
	});
	private readonly people = inject(profileOwners);
	private readonly dialog =
		viewChild<ElementRef<HTMLDialogElement>>("assistant");
	private readonly lifecycle = new AbortController();
	private stopListening: ((discard?: boolean) => void) | null = null;
	private alarm: AudioContext | null = null;

	constructor() {
		const clock = setInterval(() => this.tick(), 500);
		inject(DestroyRef).onDestroy(() => {
			clearInterval(clock);
			this.lifecycle.abort();
			this.stopListening?.(true);
			void this.alarm?.close();
		});
		this.tick();
	}

	protected open(dialog: HTMLDialogElement) {
		this.audioReady();
		if (!dialog.open) dialog.showModal();
	}

	protected closed() {
		this.stopListening?.(true);
		this.stopListening = null;
		this.listening.set(false);
		this.review.set(null);
	}

	protected remaining(timer: HouseholdTimer) {
		return formatRemaining(timer, this.now());
	}

	protected pausable(timer: HouseholdTimer) {
		return canPause(timer, this.now());
	}

	protected pause(timer: HouseholdTimer) {
		this.audioReady();
		this.saveTimers(
			this.timers().map((item) =>
				item.id === timer.id ? togglePause(item, Date.now()) : item,
			),
		);
	}

	protected cancel(timer: HouseholdTimer) {
		this.saveTimers(this.timers().filter((item) => item.id !== timer.id));
		this.tick();
	}

	protected useExample(field: HTMLInputElement, example: string) {
		field.value = example;
		field.focus();
	}

	protected run(field: HTMLInputElement) {
		return this.interpret(field, false);
	}

	private async interpret(field: HTMLInputElement, spoken: boolean) {
		this.audioReady();
		const text = field.value.trim();
		if (!text || this.busy()) return;
		this.review.set(null);
		this.busy.set(true);
		try {
			const response = await fetch("/api/v1/assistant/commands", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					text,
					today: new Intl.DateTimeFormat("sv-SE").format(new Date()),
				}),
				signal: this.deadline(),
			});
			if (!response.ok) throw new Error();
			const reply = parseReply(await response.json());
			if (spoken && reply.kind === "groceries") {
				this.status.set("Check the transcript, then tap Run to add groceries.");
				return;
			}
			await this.act(reply, field);
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.status.set("Could not reach HomeOS. Try again.");
		} finally {
			this.busy.set(false);
		}
	}

	protected async listen(field: HTMLInputElement, dialog: HTMLDialogElement) {
		if (this.stopListening) {
			this.stopListening();
			return;
		}
		this.audioReady();
		const recognizer = findRecognizer(globalThis);
		if (!recognizer) return;
		this.busy.set(true);
		this.status.set("Checking on-device speech…");
		const local = await prepareLocalSpeech(recognizer);
		this.busy.set(false);
		if (!dialog.open) return;
		if (!local) {
			this.status.set(
				"On-device speech is not available in this browser. Type your request instead.",
			);
			return;
		}
		this.listening.set(true);
		this.status.set("Listening on this device. Tap Stop when finished.");
		this.stopListening = listenOnce(
			recognizer,
			(outcome) => void this.heard(outcome, field),
		);
	}

	protected discard() {
		this.review.set(null);
		this.status.set("No calendar changes made.");
	}

	protected async save(form: HTMLFormElement, field: HTMLInputElement) {
		const review = this.review();
		const values = new FormData(form);
		const value = (key: string) => String(values.get(key) ?? "").trim();
		if (!review || !value("name") || !value("day") || this.busy()) return;
		const time = value("time");
		const draft = {
			...review.draft,
			name: value("name"),
			day: value("day"),
			person: value("person"),
			time: time ? `${time}:00` : null,
		};
		const move = review.action === "move";
		this.busy.set(true);
		try {
			const response = await fetch(
				`/api/v1/calendar/appointments${move ? `/${review.id}` : ""}`,
				{
					method: move ? "PUT" : "POST",
					headers: {
						"Content-Type": "application/json",
						...(move ? { "If-Match": review.tag ?? "" } : {}),
					},
					body: JSON.stringify(draft),
					signal: this.deadline(),
				},
			);
			if (response.status === 404 || response.status === 412) {
				this.review.set(null);
				this.status.set("Calendar changed. Please start again.");
				return;
			}
			if (!response.ok) throw new Error();
			this.review.set(null);
			field.value = "";
			this.status.set(`Saved to HomeOS for ${draft.day}.`);
			this.calendarChanged.emit();
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.status.set("Unable to save. Check the dashboard and retry.");
		} finally {
			this.busy.set(false);
		}
	}

	private async heard(outcome: ListenOutcome, field: HTMLInputElement) {
		this.stopListening = null;
		this.listening.set(false);
		if (outcome.kind === "denied") {
			this.status.set(
				"Microphone unavailable. Check browser permission or use the keyboard.",
			);
			return;
		}
		if (outcome.kind === "unheard") {
			this.status.set("Could not recognize that. Try again or type below.");
			return;
		}
		field.value = outcome.transcript;
		await this.interpret(field, true);
	}

	private async act(reply: CommandReply, field: HTMLInputElement) {
		if (reply.kind === "message") this.status.set(reply.message);
		else if (reply.kind === "timer") {
			const timers = startTimer(
				this.timers(),
				reply.seconds,
				reply.name,
				Date.now(),
				crypto.randomUUID(),
			);
			this.saveTimers(timers);
			field.value = "";
			this.status.set(
				`${timers.at(-1)?.name} started. Keep HomeOS open for the chime.`,
			);
		} else if (reply.kind === "groceries")
			await this.addGroceries(reply.items, field);
		else {
			this.review.set(reply);
			this.status.set(
				reply.action === "create"
					? "Review this new HomeOS event."
					: "Review the changes before saving.",
			);
		}
	}

	private async addGroceries(items: string[], field: HTMLInputElement) {
		const current = await fetch("/api/v1/household/groceries", {
			cache: "no-store",
			signal: this.deadline(),
		});
		const revision = current.headers.get("etag");
		const response =
			current.ok && revision
				? await fetch("/api/v1/household/groceries/additions", {
						method: "POST",
						headers: {
							"Content-Type": "application/json",
							"If-Match": revision,
						},
						body: JSON.stringify({ names: items }),
						signal: this.deadline(),
					})
				: null;
		if (!response?.ok) {
			this.status.set("Could not save. Try again.");
			return;
		}
		field.value = "";
		this.status.set(`On your grocery list: ${items.join(", ")}`);
	}

	private tick() {
		const now = Date.now();
		this.now.set(now);
		const result = ringFinished(this.timers(), now);
		this.ringing.set(result.ringing);
		if (!result.chime) return;
		this.saveTimers(result.timers);
		this.chime();
		const dialog = this.dialog()?.nativeElement;
		if (dialog && !dialog.open) dialog.showModal();
	}

	private readTimers() {
		try {
			return loadTimers(localStorage.getItem(timerKey));
		} catch {
			return [];
		}
	}

	private saveTimers(timers: HouseholdTimer[]) {
		this.timers.set(timers);
		try {
			localStorage.setItem(timerKey, JSON.stringify(timers));
		} catch {
			/* Timers keep running until reload when storage is blocked. */
		}
	}

	// Browsers allow audio only after a tap, so the alarm is prepared on each interaction.
	private audioReady() {
		try {
			this.alarm ??= new AudioContext();
			if (this.alarm.state === "suspended")
				void this.alarm.resume().catch(() => undefined);
		} catch {
			/* The timer still shows Done without audio. */
		}
	}

	private chime() {
		const alarm = this.alarm;
		if (!alarm) return;
		for (const offset of [0, 0.35, 0.7, 1.4, 1.75, 2.1]) {
			const tone = alarm.createOscillator();
			const volume = alarm.createGain();
			const start = alarm.currentTime + offset;
			tone.frequency.value = 830;
			volume.gain.setValueAtTime(0.0001, start);
			volume.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
			volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.29);
			tone.connect(volume).connect(alarm.destination);
			tone.start(start);
			tone.stop(start + 0.32);
		}
	}

	private deadline() {
		return AbortSignal.any([this.lifecycle.signal, AbortSignal.timeout(5000)]);
	}
}

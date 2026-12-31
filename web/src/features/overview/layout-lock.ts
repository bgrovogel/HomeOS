import { computed, signal } from "@angular/core";

const idleLimit = 5 * 60_000;

/** Prevent accidental edits on one display. Only the preference survives reload. */
export class LayoutLock {
	private readonly enabled = signal(false);
	private readonly editing = signal(false);
	private expires = 0;
	private timer?: number;

	/** Locked displays can still select dashboards and use their widgets. */
	readonly locked = computed(() => this.enabled() && !this.editing());
	/** Show manual relocking during an edit session. */
	readonly temporary = this.editing.asReadonly();

	constructor(
		private readonly save: (value: string) => void,
		saved: string | null,
	) {
		this.restore(saved);
	}

	/** Apply a preference from this display, closing any temporary editor. */
	restore(value: string | null) {
		this.lock();
		this.enabled.set(value === "on");
	}

	/** Set the persistent preference and immediately leave edit mode. */
	setEnabled(enabled: boolean) {
		const value = enabled ? "on" : "off";
		this.restore(value);
		this.save(value);
	}

	/** Start a temporary edit session after a deliberate hold. */
	unlock() {
		if (!this.locked()) return;
		this.editing.set(true);
		this.extend();
	}

	/** Reset the idle deadline only on user input, never on background refresh. */
	activity() {
		if (!this.editing()) return;
		if (Date.now() >= this.expires) this.lock();
		else this.extend();
	}

	private extend() {
		this.expires = Date.now() + idleLimit;
		window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => this.lock(), idleLimit);
	}

	/** Discard the temporary unlock when the display is left unattended. */
	lock() {
		window.clearTimeout(this.timer);
		this.editing.set(false);
	}
}

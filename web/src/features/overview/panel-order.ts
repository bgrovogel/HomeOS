import {
	afterNextRender,
	Component,
	effect,
	Injector,
	inject,
	input,
	output,
	signal,
} from "@angular/core";
import { Button } from "../../shared/ui/button";

/** Reorder the saved Overview list with a grip, a position picker or a first-place shortcut. */
@Component({
	selector: "homeos-panel-order",
	imports: [Button],
	host: { "(window:keydown.escape)": "endDrag()" },
	templateUrl: "./panel-order.html",
	styleUrl: "./panel-order.css",
})
export class PanelOrder<T extends string> {
	/** All supported panels in their saved order, including hidden panels. */
	readonly panels = input.required<readonly T[]>();
	/** Visibility on this display. */
	readonly visible = input.required<Record<T, boolean>>();
	/** Requested destination in the one-based list. */
	readonly moved = output<{ panel: T; position: number }>();
	private readonly injector = inject(Injector);
	protected readonly message = signal("");
	protected readonly drag = signal<{
		pointer: number;
		panel: T;
		target: number | null;
	} | null>(null);

	private readonly edgeScroll = signal<{
		event: PointerEvent;
		list: HTMLOListElement;
		step: number;
	} | null>(null);

	constructor() {
		// Keep distant rows reachable while a finger holds the grip near a screen edge.
		effect((onCleanup) => {
			const edge = this.edgeScroll();
			const drag = this.drag();
			if (!edge || !drag) return;
			let frame: number;
			const scroll = () => {
				const bounds = edge.list.getBoundingClientRect();
				const lastTarget = edge.step < 0 ? 0 : edge.list.children.length - 1;
				if (drag.target === lastTarget) return;
				if (
					edge.step < 0
						? bounds.top >= edge.event.clientY
						: bounds.bottom <= edge.event.clientY
				)
					return;
				const top = window.scrollY;
				window.scrollBy({ top: edge.step, behavior: "instant" });
				if (window.scrollY === top) return;
				const target = this.rowAt(edge.event, edge.list);
				if (target !== drag.target) {
					this.drag.set({ ...drag, target });
					return;
				}
				frame = requestAnimationFrame(scroll);
			};
			frame = requestAnimationFrame(scroll);
			onCleanup(() => cancelAnimationFrame(frame));
		});
	}

	protected move(panel: T, position: number, control?: EventTarget | null) {
		if (this.panels()[position - 1] === panel) return;
		this.moved.emit({ panel, position });
		this.message.set(
			`${panel} moved to position ${position} of ${this.panels().length}.`,
		);
		// Moving a tracked DOM row can temporarily detach the focused control.
		if (control instanceof HTMLElement)
			afterNextRender(() => control.focus(), { injector: this.injector });
	}

	protected start(event: PointerEvent, panel: T) {
		if (event.button !== 0 || !event.isPrimary || this.drag()) return;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		this.drag.set({ pointer: event.pointerId, panel, target: null });
	}

	protected preview(event: PointerEvent, list: HTMLOListElement) {
		const drag = this.drag();
		if (drag?.pointer !== event.pointerId) return;
		const target = this.rowAt(event, list);
		const edge = 88;
		const step =
			event.clientY < edge ? -8 : event.clientY > innerHeight - edge ? 8 : 0;
		this.edgeScroll.set(step ? { event, list, step } : null);
		if (target !== drag.target) this.drag.set({ ...drag, target });
	}

	protected drop(event: PointerEvent, list: HTMLOListElement) {
		const drag = this.drag();
		if (drag?.pointer !== event.pointerId) return;
		this.endDrag();
		const target = this.rowAt(event, list);
		if (target !== null) this.move(drag.panel, target + 1);
	}

	protected cancel(event: PointerEvent) {
		if (this.drag()?.pointer === event.pointerId) this.endDrag();
	}

	protected endDrag() {
		this.drag.set(null);
		this.edgeScroll.set(null);
	}

	private rowAt(event: PointerEvent, list: HTMLOListElement) {
		const row = document
			.elementFromPoint(event.clientX, event.clientY)
			?.closest("li");
		return row?.parentElement === list
			? Array.from(list.children).indexOf(row)
			: null;
	}
}

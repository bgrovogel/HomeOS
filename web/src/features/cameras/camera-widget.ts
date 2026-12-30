import {
	Component,
	computed,
	DestroyRef,
	inject,
	input,
	output,
	signal,
} from "@angular/core";
import * as v from "valibot";
import { Button } from "../../shared/ui/button";
import { Field } from "../../shared/ui/field";
import { Icon } from "../../shared/ui/icon";
import type { WidgetContent } from "../../shared/ui/widget-content";
import { watchCameraTrust } from "./camera-pilot-proof";
import {
	type CameraShortcut,
	openModeKey,
	readCameraOpenMode,
} from "./camera-shortcut";
import { LocalCameraThumbnail } from "./local-camera-thumbnail";
import {
	cameraKeyShape,
	type PairedCamera,
	readPairedCameras,
} from "./paired-camera-catalog";

const pinsKey = "homeos.cameraPilot.pins";
const pinsShape = v.pipe(v.array(cameraKeyShape), v.maxLength(16));

function loadPins() {
	try {
		return new Set(
			v.parse(pinsShape, JSON.parse(localStorage.getItem(pinsKey) ?? "[]")),
		);
	} catch {
		return new Set<string>();
	}
}

/** Shows the cameras pinned to this Overview on a paired browser. */
@Component({
	selector: "homeos-camera-widget",
	imports: [Icon, Button, Field, LocalCameraThumbnail],
	templateUrl: "./camera-widget.html",
	styleUrl: "./camera-widget.css",
})
export class CameraWidget {
	/** Optional display preferences for the Overview instance. */
	readonly widget = input<WidgetContent>();
	/** Requests that the Cameras view open this approved camera. */
	readonly cameraSelected = output<CameraShortcut>();
	protected readonly openMode = signal(readCameraOpenMode());
	protected readonly pins = signal(loadPins());
	protected readonly cameras = signal<PairedCamera[]>([]);
	protected readonly pinned = computed(() =>
		this.cameras().filter(({ key }) => this.pins().has(key)),
	);
	protected readonly status = signal("loading");
	protected readonly temporary = signal(false);
	private readonly lifecycle = new AbortController();

	constructor() {
		inject(DestroyRef).onDestroy(() => this.lifecycle.abort());
		watchCameraTrust(this.lifecycle.signal, () => {
			this.lifecycle.abort();
			this.cameras.set([]);
			this.status.set("unpaired");
		});
		void this.load();
	}

	protected async load() {
		this.status.set("loading");
		const catalog = await readPairedCameras(this.lifecycle.signal, () => {
			this.cameras.set([]);
			void this.load();
		});
		if (this.lifecycle.signal.aborted) return;
		this.status.set(catalog.status);
		this.cameras.set(catalog.status === "ready" ? catalog.cameras : []);
	}

	protected togglePin(key: string, checked: boolean) {
		const pins = new Set(this.pins());
		if (checked) pins.add(key);
		else pins.delete(key);
		this.savePins(pins);
	}

	protected resetPins() {
		this.savePins(new Set());
	}

	protected openCamera(event: MouseEvent, key: string) {
		if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey)
			this.cameraSelected.emit({ key, mode: this.openMode() });
	}

	protected setOpenMode(mode: string) {
		if (mode !== "live" && mode !== "snapshot") return;
		this.openMode.set(mode);
		try {
			localStorage.setItem(openModeKey, mode);
		} catch {
			this.temporary.set(true);
		}
	}

	private savePins(pins: Set<string>) {
		const visible = this.cameras()
			.map(({ key }) => key)
			.filter((key) => pins.has(key));
		const bounded = new Set([...new Set([...visible, ...pins])].slice(0, 16));
		this.pins.set(bounded);
		try {
			localStorage.setItem(pinsKey, JSON.stringify([...bounded]));
		} catch {
			this.temporary.set(true);
		}
	}
}

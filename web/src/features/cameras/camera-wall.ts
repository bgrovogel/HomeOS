import {
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	type ElementRef,
	inject,
	signal,
	viewChild,
} from "@angular/core";
import { Button } from "../../shared/ui/button";
import { Card } from "../../shared/ui/card";
import { Dialog } from "../../shared/ui/dialog";
import { Icon } from "../../shared/ui/icon";

type CameraStatus = "live" | "snapshot" | "offline";

interface DemoCamera {
	readonly id: string;
	readonly name: string;
	readonly snapshot: string;
	readonly stream: string | null;
	readonly status: CameraStatus;
	readonly statusLabel: string;
	readonly updatedLabel: string;
}

interface PreviewSession {
	readonly camera: DemoCamera;
}

type Playback = "connecting" | "playing" | "fallback" | "snapshot" | "offline";

const cameras: readonly DemoCamera[] = [
	{
		id: "entrance",
		name: "Demo entrance",
		snapshot: "/camera-demo/entrance.png",
		stream: "/camera-demo/entrance.webm",
		status: "live",
		statusLabel: "Live",
		updatedLabel: "Updated 8s ago",
	},
	{
		id: "courtyard",
		name: "Demo courtyard",
		snapshot: "/camera-demo/courtyard.png",
		stream: null,
		status: "snapshot",
		statusLabel: "Snapshot",
		updatedLabel: "Updated 15s ago",
	},
	{
		id: "garden",
		name: "Demo garden",
		snapshot: "/camera-demo/courtyard.png",
		stream: null,
		status: "offline",
		statusLabel: "Offline",
		updatedLabel: "Last seen 12 min ago",
	},
];

const playbackLabel: Record<Playback, string> = {
	connecting: "Connecting to live preview…",
	playing: "Live simulation",
	fallback: "Live preview unavailable. Showing the last snapshot.",
	snapshot: "Snapshot only",
	offline: "This simulated camera is offline.",
};

/** Camera wall and single-stream viewer for the isolated Development profile. */
@Component({
	selector: "homeos-camera-wall",
	imports: [Button, Card, Dialog, Icon],
	templateUrl: "./camera-wall.html",
	styleUrl: "./camera-wall.css",
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CameraWall {
	protected readonly cameras = cameras;
	protected readonly playbackLabel = playbackLabel;
	protected readonly active = signal<PreviewSession | null>(null);
	protected readonly playback = signal<Playback>("snapshot");
	private readonly player = viewChild<ElementRef<HTMLVideoElement>>("player");
	private deadline: ReturnType<typeof setTimeout> | undefined;

	constructor() {
		inject(DestroyRef).onDestroy(() => this.stop());
	}

	protected chipIcon(status: CameraStatus): string {
		if (status === "snapshot") return "camera";
		if (status === "offline") return "eye-off";
		return "cctv";
	}

	protected open(camera: DemoCamera) {
		this.start(camera);
	}

	protected retry() {
		const session = this.active();
		if (session?.camera.stream) this.start(session.camera);
	}

	protected closed() {
		this.stop();
		this.active.set(null);
	}

	protected playing(session: PreviewSession) {
		if (session !== this.active()) return;
		this.clearDeadline();
		this.playback.set("playing");
	}

	protected waiting(session: PreviewSession) {
		if (session !== this.active() || this.playback() === "fallback") return;
		this.playback.set("connecting");
		this.watch(session);
	}

	protected failed(session: PreviewSession) {
		if (session !== this.active()) return;
		this.playback.set("fallback");
		this.stop();
	}

	private start(camera: DemoCamera) {
		this.stop();
		const session = { camera };
		this.playback.set(
			camera.status === "offline"
				? "offline"
				: camera.stream
					? "connecting"
					: "snapshot",
		);
		this.active.set(session);
		if (camera.stream) this.watch(session);
		return session;
	}

	private watch(session: PreviewSession) {
		if (this.deadline !== undefined) return;
		this.deadline = setTimeout(() => this.failed(session), 6000);
	}

	private clearDeadline() {
		clearTimeout(this.deadline);
		this.deadline = undefined;
	}

	private stop() {
		this.clearDeadline();
		const video = this.player()?.nativeElement;
		if (!video) return;
		video.pause();
		video.removeAttribute("src");
		video.load();
	}
}

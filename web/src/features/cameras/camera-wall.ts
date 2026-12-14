import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	type ElementRef,
	Injector,
	inject,
	signal,
	viewChild,
} from "@angular/core";

interface DemoCamera {
	readonly id: string;
	readonly name: string;
	readonly snapshot: string;
	readonly stream: string | null;
}

interface PreviewSession {
	readonly camera: DemoCamera;
}

type Playback = "connecting" | "playing" | "fallback" | "snapshot";

const cameras: readonly DemoCamera[] = [
	{
		id: "entrance",
		name: "Demo entrance",
		snapshot: "/camera-demo/entrance.png",
		stream: "/camera-demo/entrance.webm",
	},
	{
		id: "courtyard",
		name: "Demo courtyard",
		snapshot: "/camera-demo/courtyard.png",
		stream: null,
	},
];

const playbackLabel: Record<Playback, string> = {
	connecting: "Connecting to live preview…",
	playing: "Live simulation",
	fallback: "Live preview unavailable. Showing the last snapshot.",
	snapshot: "Snapshot only",
};

/** Camera wall and single-stream viewer for the isolated Development profile. */
@Component({
	selector: "homeos-camera-wall",
	templateUrl: "./camera-wall.html",
	styleUrl: "./camera-wall.css",
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CameraWall {
	protected readonly cameras = cameras;
	protected readonly playbackLabel = playbackLabel;
	protected readonly active = signal<PreviewSession | null>(null);
	protected readonly playback = signal<Playback>("snapshot");
	private readonly injector = inject(Injector);
	private readonly player = viewChild<ElementRef<HTMLVideoElement>>("player");
	private deadline: ReturnType<typeof setTimeout> | undefined;

	constructor() {
		inject(DestroyRef).onDestroy(() => this.stop());
	}

	protected open(camera: DemoCamera, viewer: HTMLDialogElement) {
		const session = this.start(camera);
		afterNextRender(
			{
				write: () => {
					if (this.active() === session) viewer.showModal();
				},
			},
			{ injector: this.injector },
		);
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
		this.playback.set(camera.stream ? "connecting" : "snapshot");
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

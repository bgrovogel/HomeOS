import { Injectable } from "@angular/core";

const maxPlaying = 2;
type StopStream = () => Promise<unknown>;

/** Coordinates the two playback slots on one camera wall. */
@Injectable()
export class CameraWallPlayback {
	private readonly playing = new Map<AbortSignal, StopStream>();
	private pending = Promise.resolve();

	/** Claims a slot, closing the oldest player when both slots are in use. */
	open(signal: AbortSignal, stop: StopStream) {
		const ready = this.pending.then(async () => {
			if (signal.aborted) return;
			const oldest =
				this.playing.size >= maxPlaying
					? this.playing.values().next().value
					: undefined;
			if (oldest) await oldest();
			if (!signal.aborted) this.playing.set(signal, stop);
		});
		this.pending = ready.then(
			() => undefined,
			() => undefined,
		);
		return ready;
	}

	/** Releases the slot registered for the given playback attempt. */
	release(signal: AbortSignal) {
		this.playing.delete(signal);
	}
}

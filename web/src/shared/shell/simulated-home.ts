import { Injectable, signal } from "@angular/core";

/** Simulated whole-home scene used by the persistent home-control strip. */
export type SimulatedScene = "day" | "evening" | "off";

/** Holds simulated scene, climate, media and security state for the shell. */
@Injectable({ providedIn: "root" })
export class SimulatedHome {
	private readonly sceneState = signal<SimulatedScene>("day");
	private readonly temperatureState = signal(72);
	private readonly mediaState = signal(false);
	private readonly armedState = signal(true);

	/** Current simulated scene. */
	readonly scene = this.sceneState.asReadonly();
	/** Current simulated climate target in degrees Fahrenheit. */
	readonly temperature = this.temperatureState.asReadonly();
	/** True when simulated media is playing. */
	readonly mediaPlaying = this.mediaState.asReadonly();
	/** True when the simulated alarm is armed. */
	readonly armed = this.armedState.asReadonly();

	/** Applies a simulated whole-home scene. */
	applyScene(scene: SimulatedScene) {
		this.sceneState.set(scene);
	}

	/** Nudges the simulated climate target within the house limits. */
	adjustTemperature(delta: number) {
		this.temperatureState.update((value) =>
			Math.min(85, Math.max(58, value + delta)),
		);
	}

	/** Replaces the simulated climate target. */
	setTemperature(value: number) {
		this.temperatureState.set(Math.min(85, Math.max(58, Math.round(value))));
	}

	/** Toggles simulated media playback. */
	toggleMedia() {
		this.mediaState.update((playing) => !playing);
	}

	/** Toggles the simulated alarm. */
	toggleArmed() {
		this.armedState.update((armed) => !armed);
	}

	/** Visible scene label for the home-control strip. */
	sceneLabel() {
		if (this.sceneState() === "evening") return "Evening";
		if (this.sceneState() === "off") return "All off";
		return "Day";
	}
}

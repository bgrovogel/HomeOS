import { Component, input } from "@angular/core";

/** Surface card used to group related content. */
@Component({
	selector: "hos-card",
	template: `<section class="hos-card" [attr.aria-label]="label() || null"><ng-content /></section>`,
	styleUrl: "./card.css",
})
export class Card {
	/** Optional accessible name when the card has no heading. */
	readonly label = input("");
}

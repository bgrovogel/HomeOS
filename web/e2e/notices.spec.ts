import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

// MIT, OFL and ISC ask for the notice to travel with every copy we serve.
for (const [path, notice] of [
	["/3rdpartylicenses.txt", "three.js authors"],
	["/fonts/figtree-OFL.txt", "SIL OPEN FONT LICENSE"],
	["/fonts/plus-jakarta-sans-OFL.txt", "SIL OPEN FONT LICENSE"],
	["/icons/LICENSE.txt", "ISC License"],
	["/camera-player/eventemitter3-LICENSE.txt", "Arnout Kazemier"],
	["/camera-player/url-toolkit-LICENSE.txt", "Apache License"],
	["/camera-player/common-media-library-LICENSE.txt", "Apache License"],
	["/camera-player/common-media-library-NOTICE.txt", "Streaming Video"],
] as const) {
	test(`the built site ships ${path}`, async ({ request }) => {
		// Act
		const response = await request.get(path);
		// Assert
		expect(
			await response.text(),
			"The served build should include this license notice",
		).toContain(notice);
	});
}

// hls.js builds these into its player file, so upgrading it can change which notices are owed.
test("the camera player bundles only the libraries we ship notices for", () => {
	// Arrange
	const map = JSON.parse(
		readFileSync("node_modules/hls.js/dist/hls.light.min.js.map", "utf8"),
	) as { sources: string[] };

	// Act
	const bundled = map.sources
		.map((source) => /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(source)?.[1])
		.filter((name) => name !== undefined);

	// Assert
	expect(
		[...new Set(bundled)].sort(),
		"Add a notice for any newly bundled library",
	).toEqual(["@svta/common-media-library", "eventemitter3", "url-toolkit"]);
});

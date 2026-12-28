import { expect, test } from "./fixtures";

// MIT, OFL and ISC ask for the notice to travel with every copy we serve.
for (const [path, notice] of [
	["/3rdpartylicenses.txt", "three.js authors"],
	["/fonts/figtree-OFL.txt", "SIL OPEN FONT LICENSE"],
	["/fonts/plus-jakarta-sans-OFL.txt", "SIL OPEN FONT LICENSE"],
	["/icons/LICENSE.txt", "ISC License"],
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

# 3D house reference

This is project reference material for the household's private HomeOS repository.

## Sources and confidence

| Source | Use |
| --- | --- |
| Owner-provided land survey | Authoritative lot boundaries and surveyed exterior footprint. |
| Mirrored floor plan supplied in the project conversation | Approximate room arrangement. The drawing has known interior errors and approximate dimensions. |
| [Zillow listing](https://www.zillow.com/homedetails/1529-Shenandoah-Trl-Anna-TX-75409/457625099_zpid/) | Listing photos and reported bedroom dimensions. Confirm the bedroom labels, orientation, and dimensions before using them to scale the model. |
| Future owner photos and measurements | Validate room connections, door swings, windows, ceiling heights, and disputed details. |

## When the 3D migration starts

1. Match each photo and reported bedroom dimension to a room or viewpoint. Record the source and flag ambiguous matches.
2. Align the shell with the survey. Correct interior connections, doors, windows, and sightlines using the available evidence.
3. Mark approximate geometry in the model and prioritize checks where the sources disagree.
4. Keep the walkthrough and camera and light interactions usable on touch and keyboard. Include reduced-motion support and check performance on a Pi 5.
5. Retain asset licenses. Use listing imagery as a reference and obtain permission before redistributing imagery in a release.

The listing dimensions have been identified as a source to consult. They have not been transcribed or independently checked. Source attachments remain in the project conversation until approved copies are added as reference assets.

# Angular core

This directory owns client configuration and shared runtime services used by feature components.

`live.ts` keeps open screens current: it refreshes every ten seconds while the page is visible and moves selections on today to the new day. A screen with an open editor or review does not reload underneath it.

Core can depend on Angular, runtime validation libraries and other Core files. Compose dashboard features in [the client entry point](../../main.ts). Colour-mode resolution and the Soft Violet tokens live in [theme](theme/README.md). Shared primitives and the Direction D shell live in [shared](../shared/README.md).

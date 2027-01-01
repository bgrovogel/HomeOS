# Calendar feature

This feature renders the household agenda and owns the calendar editor and subscription controls.

Day, week and month views use Direction D Soft Violet cards, person filter chips and `--hos-person-*` slot colours. Profile names never appear in the stylesheet. Shared buttons, fields and avatars come from [the UI primitives](../../shared/ui/README.md).

It uses hosting configuration from [Angular Core](../../core/README.md). The API owns calendar persistence and controls which features are available.

**Search events** matches part of the title in the displayed dates. **Event type** narrows the results to all-day or timed entries. Both filters apply to the selected profile, including shared events, and follow the view when you change dates. **Clear filters** keeps the selected profile and returns focus to search.

Each panel filters its own loaded events in memory. Search text and event type stay out of requests and saved preferences. Reloading resets both.

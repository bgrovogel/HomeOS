# Calendar feature

This feature renders the household agenda and owns the calendar editor and subscription controls.

Day, week and month views use Direction D Soft Violet cards, person filter chips and `--hos-person-*` slot colours. Profile names never appear in the stylesheet. Shared buttons, fields and avatars come from [the UI primitives](../../shared/ui/README.md).

It uses hosting configuration from [Angular Core](../../core/README.md). The API owns calendar persistence and controls which features are available.

**Search events** matches part of the title in the displayed dates. **Event type** narrows the results to all-day or timed entries. Both filters apply to the selected profile, including shared events, and follow the view when you change dates. **Clear filters** keeps the selected profile and returns focus to search.

Each panel filters its own loaded events in memory. Search text and event type stay out of requests and saved preferences. Reloading resets both.

### Calendar source and category

Choose **Calendar source** to show just HomeOS, the household file or a particular linked subscription. Two calendars assigned to the same person have independent identifiers. The picker uses provider and owner plus a number for duplicate labels. Removing the selected subscription resets the source on the next successful list refresh.

Enter an optional **Category** when creating or editing an event. Local appointments accept a single label of up to 60 characters. Each imported occurrence can carry multiple iCalendar CATEGORIES values. Choose **Uncategorized** to find events without labels. Filters combine with the current person and period. Clear filters resets the search, timing, calendar and category. The person selection stays active. Source and category choices are local to the current panel and reset on reload.

### Google subscriptions

On a computer, open Google Calendar settings, select the calendar you manage, then open **Integrate calendar** and copy the **Secret address in iCal format**. Follow [Google’s guide](https://support.google.com/calendar/answer/37648?hl=en). If the owner alone can see this address, have them enter it on a trusted display. Work and school policies may restrict it. Keep the link private. A sharing invitation opens a web page and cannot serve as an ICS subscription. This form imports read-only events for everyone on this installation. The person filter controls the display, not permissions. Category options depend on labels present in the imported event data.

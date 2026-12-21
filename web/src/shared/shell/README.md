# Application shell

This directory owns the Direction D AppShell: wall icon rail, desktop grouped sidebar, phone tab bar, home-control strip and quick add.

Breakpoints live in `breakpoints.ts`: phone below 900 px, wall from 900 to 1399 px, desktop from 1400 px. Navigation order is supplied by the application entry point so the shell never imports a feature. Each display also shows a This display account block with the active profile, person-slot avatar, profile switcher and light or dark toggle. Skip to content focuses `#dashboard-main` without changing the current route hash.

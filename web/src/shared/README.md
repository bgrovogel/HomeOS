# Shared client UI

This directory owns the Direction D primitives and application shell used by every dashboard route.

`ui/` contains presentational controls that read only semantic `--hos-*` tokens. `shell/` owns the documented phone, wall and desktop layouts, the persistent home-control strip and quick add. Shared code may depend on Core, and features compose these controls at the application boundary.

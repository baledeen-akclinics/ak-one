# Design Tokens as Android Resources (Colors, Inter Font, Radii)

- **Phase / Pass:** `phase-0`, Pass 0.1.4 groundwork (Design System)
- **Feature / Module:** `design-system-tokens`
- **Branch:** `main`
- **Commit Subject:** `[phase-0/design-system-tokens] Add design tokens as Android resources`
- **Recorded At:** 2026-12-16
- **Status:** Resources and docs only. No Kotlin changed. `assembleDebug` passes.

## Description
Turns the product-provided design tokens into Android resources: a color palette with light and dark
surface tokens, corner-radius dimens, and a bundled Inter font family (weights 300–700). The tokens are stored
as the source of truth, together with a mapping guide that the Pass 0.1.4 `AKClinicsTheme` will follow.

## Context of Changes Made
- Harness Pass 0.1.4 requires `AKClinicsTheme` tokens. These resources give the theme one source of values, so Kotlin
  never hardcodes hex, dp, or font values.
- Inter is bundled rather than loaded through downloadable fonts, because sideloaded company phones may lack the Google font provider.
- `DESIGN_SYSTEM.md` defines how the tokens map to:
  - M3 color roles
  - CRM lead-status `color` tokens (`primary|success|info|warning|danger|secondary`)
  - the type scale and the shape scale
  It also records measured WCAG contrast ratios.
- Derived or assumed values are flagged for design to confirm:
  - dark divider (reuses the dark border)
  - text sizes (M3 defaults)
  - container tints

## Flow Diagram
```mermaid
flowchart LR
    A["design-tokens.json (source of truth)"] --> B["res/values/colors.xml"]
    A --> C["res/values-night/colors.xml"]
    A --> D["res/values/dimens.xml"]
    A --> E["res/font/inter.xml + inter_*.ttf"]
    B --> F["AKClinicsTheme (Pass 0.1.4)"]
    C --> F
    D --> F
    E --> F
    G["DESIGN_SYSTEM.md mapping rules"] --> F
    F --> H["MaterialTheme + AKExtendedColors"]
```

## Relevant Details & Changed Files
- **Added:**
  - `app/src/main/res/values/colors.xml`, `app/src/main/res/values-night/colors.xml`
  - `app/src/main/res/values/dimens.xml`, `app/src/main/res/values-night/themes.xml`
  - `app/src/main/res/font/inter.xml`, `inter_{light,regular,medium,semibold,bold}.ttf` (Inter v4.1)
  - `licenses/Inter-OFL.txt`
  - `.claude/design/design-tokens.json`, `.claude/design/DESIGN_SYSTEM.md`
- **Modified:**
  - `app/src/main/res/values/themes.xml` (`windowBackground` = `@color/ak_page`)
  - `.claude/harness/harness.md` (Pass 0.1.4)
  - `CLAUDE.md`
- **Size impact:** about 2 MB of TTFs. R8 resource shrinking in Pass 6.2 keeps only the referenced fonts.
- **Verification:** `gradlew :app:assembleDebug` succeeded.

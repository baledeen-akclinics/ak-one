# AK Clinics Dialer — Design System Tokens & Mapping Rules

> **Source of truth:** `.claude/design/design-tokens.json` (provided by product, 2026-12-16).
> **Android resources generated from it:** `app/src/main/res/values/colors.xml`, `values-night/colors.xml`,
> `values/dimens.xml`, `res/font/inter.xml` (+ `inter_*.ttf`), `values(-night)/themes.xml`.
> If a token changes, update the JSON first, then the resources, then this file. Never hardcode hex/dp in Kotlin.

## 1. Resource Inventory

| Token group | Android resource | Notes |
| :--- | :--- | :--- |
| Brand / intent | `@color/ak_primary`, `ak_primary_pressed`, `ak_on_primary`, `ak_success`, `ak_info`, `ak_warning`, `ak_danger` | Same in light & dark |
| Grays | `@color/ak_gray_100` … `ak_gray_900` | Same in light & dark |
| Theme-aware | `@color/ak_page`, `ak_surface`, `ak_text`, `ak_border`, `ak_divider` | `values-night` overrides; dark `ak_divider` reuses dark border (**no dark divider in source — confirm**) |
| Status aliases | `@color/ak_status_online` (success), `ak_status_on_call` (primary), `ak_status_idle` (warning), `ak_status_offline` (gray 500), `ak_high_value` (warning), `ak_error` (danger) | Harness Pass 0.1.4 tokens |
| Radius | `@dimen/ak_radius_control` 8dp, `ak_radius_card` 10dp, `ak_radius_lg` 16dp, `ak_radius_pill` 999dp | |
| Font | `@font/inter` (300 Light, 400 Regular, 500 Medium, 600 SemiBold, 700 Bold) | Bundled Inter v4.1 TTFs, OFL (`/licenses/Inter-OFL.txt`) |

## 2. Compose Usage (Pass 0.1.4 — `core/designsystem`)

* `AKClinicsTheme` builds `lightColorScheme` / `darkColorScheme` with `colorResource(...)`-equivalent constants
  defined **once** in `core/designsystem/Color.kt` that mirror the resources (or read via `colorResource` at the theme root only).
  Composables never call `colorResource` / hex directly — they use `MaterialTheme.colorScheme` or `AKTheme.extendedColors`.
* Font: `val Inter = FontFamily(Font(R.font.inter_light, FontWeight.Light), Font(R.font.inter_regular, FontWeight.Normal),
  Font(R.font.inter_medium, FontWeight.Medium), Font(R.font.inter_semibold, FontWeight.SemiBold), Font(R.font.inter_bold, FontWeight.Bold))`.
* Extended (non-M3) colors — `success`, `info`, `warning`, `statusOnline/OnCall/Idle/Offline`, `highValue`, `divider`, `border`, `page`,
  gray scale — exposed through an `@Immutable` `AKExtendedColors` + `staticCompositionLocalOf`.
* The scaffold's `ui/theme/Color.kt` (Material Theme Builder sample) is replaced in Pass 0.1.4.

## 3. Material 3 Color Role Mapping

| M3 role | Light | Dark |
| :--- | :--- | :--- |
| `primary` / `onPrimary` | `ak_primary` / `ak_on_primary` | same |
| `primaryContainer` / `onPrimaryContainer` | `ak_primary` @ 10% over `ak_surface` / `ak_primary` | `ak_primary` @ 15% over `ak_surface` / `ak_primary` |
| `secondary` / `onSecondary` | `ak_gray_700` / white | `ak_gray_400` / `ak_gray_900` |
| `tertiary` / `onTertiary` | `ak_info` / white | same |
| `error` / `onError` | `ak_danger` / white | same |
| `background` / `onBackground` | `ak_page` / `ak_text` | `ak_page` / `ak_text` |
| `surface`, `surfaceContainer*` / `onSurface` | `ak_surface` / `ak_text` (flat cards on gray page) | `ak_surface` / `ak_text` |
| `onSurfaceVariant` (secondary text) | `ak_gray_700` (AA on white; `ak_gray_600` only for ≥ 18sp text / icons) | `ak_gray_500` |
| `outline` / `outlineVariant` | `ak_divider` / `ak_border` | `ak_divider` / `ak_border` |
| Pressed state for filled primary | `ak_primary_pressed` | same |

Rows using `@ N%` or `ak_gray_*` for secondary/onSurfaceVariant are **derived defaults** (not in the token source) — adjust if design provides values.

## 4. CRM Lead-Status Color Tokens

`GET /leads/lead-statuses` returns `color` ∈ `primary | success | info | warning | danger | secondary`. Map in one pure function
(`LeadStatusColor` → token), never by string compare in Composables:

| CRM `color` | Pill text / icon | Pill background |
| :--- | :--- | :--- |
| `primary` | `ak_primary` | `ak_primary` @ 12% |
| `success` | `ak_success` (dark: same) | `ak_success` @ 12% |
| `info` | `ak_info` | `ak_info` @ 12% |
| `warning` | `ak_gray_900` (contrast) | `ak_warning` @ 20% |
| `danger` | `ak_danger` | `ak_danger` @ 12% |
| `secondary` | `ak_gray_700` (dark: `ak_gray_400`) | `ak_gray_300` (dark: `ak_border`) |
| unknown | `ak_gray_700` | `ak_gray_200` |

## 5. Type Scale (Inter) — proposed defaults

Sizes are not in the token source; these follow M3 defaults with Inter weights. Adjust if design provides a scale.

| M3 style | Size / line height | Weight |
| :--- | :--- | :--- |
| `displaySmall` (KPI numbers) | 36 / 44 sp | 300 Light |
| `headlineSmall` | 24 / 32 sp | 600 SemiBold |
| `titleLarge` | 20 / 28 sp | 600 SemiBold |
| `titleMedium` | 16 / 24 sp | 600 SemiBold |
| `titleSmall` | 14 / 20 sp | 500 Medium |
| `bodyLarge` | 16 / 24 sp | 400 Regular |
| `bodyMedium` | 14 / 20 sp | 400 Regular |
| `bodySmall` | 12 / 16 sp | 400 Regular |
| `labelLarge` (buttons) | 14 / 20 sp | 600 SemiBold |
| `labelMedium` (chips, pills) | 12 / 16 sp | 500 Medium |
| `labelSmall` | 11 / 16 sp | 500 Medium |
| Emphasis (patient name, timers) | — | 700 Bold |

## 6. Shape Mapping

| M3 `Shapes` | Token |
| :--- | :--- |
| `extraSmall`, `small` (text fields, buttons, chips, menus) | `radius.control` 8dp |
| `medium` (cards, list rows, banners) | `radius.card` 10dp |
| `large`, `extraLarge` (bottom sheets, dialogs, hero/next-call card) | `radius.lg` 16dp |
| Status pills, badges, avatars, FAB | `radius.pill` → `CircleShape` / `RoundedCornerShape(50)` |

## 7. Accessibility Notes (WCAG 2.1)

* Measured ratios: white on primary 2.90:1, white on pressed 3.25:1, danger on white 3.68:1, gray 600 on white 3.79:1, gray 700 on white ≥ 4.5:1, gray 900 on warning 10.7:1.
* White on `#009EF7` (primary buttons) is ≈ 2.9:1 — below 4.5:1 for normal text. Use `labelLarge` SemiBold 14sp+ and keep
  buttons ≥ 48dp; flag to design if AA compliance is required.
* `#F1416C` (danger) as text only for ≥ 14sp SemiBold+ (error messages) or icons.
* `#FFC700` (warning, 1.56:1) and `#50CD89` (success, 2.01:1) on white are low-contrast as text — use them as fills/icons with `ak_gray_900` text.
* Never encode status by color alone: every status pill also shows its label (`ONLINE`, `IDLE`, grade name).

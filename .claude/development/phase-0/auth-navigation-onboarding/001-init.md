# init

- **Phase / Pass:** `phase-0` (Pass 0.2)
- **Feature / Module:** `auth-navigation-onboarding`
- **Branch:** `spec/inbound-requirements-scope`
- **Commit Ref:** `abbd758`
- **Recorded At:** 2026-12-16T08:07:26.918Z

## Description
init

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-0` / `auth-navigation-onboarding` per `.claude/harness/harness.md`.
- **Change Footprint:** 2 file(s) (2 added).
- **Key Symbols Touched:** `MainNavigation`, `backStack`, `Main`

## Flow Diagram
```mermaid
flowchart LR
    A["Commit Change"] --> B["auth-navigation-onboarding"]
    B --> C["Navigation.kt, NavigationKeys.kt"]
```

## Key Code Snippet (`app/src/main/kotlin/com/akclinics/akone/Navigation.kt`)
```kotlin
@Composable
fun MainNavigation() {
  val backStack = rememberNavBackStack(Main)
  NavDisplay(
    backStack = backStack,
    onBack = { backStack.removeLastOrNull() },
    entryProvider =
      entryProvider {
        entry<Main> {
          MainScreen(onItemClick = { navKey -> backStack.add(navKey) })
        }
      },
```

## Changed Files
- `[A]` `app/src/main/kotlin/com/akclinics/akone/Navigation.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/akone/NavigationKeys.kt`

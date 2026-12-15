---
name: jetpack-compose-ui
description: Implements Jetpack Compose UI screens, Material 3 components, state hoisting, side effects, LazyColumn lists, forms, and previews. Use when building or reviewing any Compose screen, dialog, bottom sheet, or reusable component in presentation/ or core/designsystem/ for the AK Clinics Sales Dialer app.
---

# Jetpack Compose UI & Material 3 Guidelines

Grounded in official Jetpack Compose guidance (`developer.android.com/develop/ui/compose`) and `.claude/harness/harness.md`.

## 1. Screen Structure: Stateful Route + Stateless Screen

Split every screen into two composables:
1. **Route / Stateful Composable:** Injects `@HiltViewModel`, collects `uiState` via `collectAsStateWithLifecycle()`, handles navigation/one-off effects, and forwards callbacks.
2. **Stateless Content Composable:** Accepts pure `uiState` and lambda callbacks (`onCallClick: (String) -> Unit`). Easy to `@Preview` and test with `createComposeRule()`.

Navigation uses **Jetpack Navigation 3** (see the `navigation-3` skill): routes are `@Serializable` `NavKey`s, the app owns the back stack (`rememberNavBackStack`), and `NavDisplay`'s `entryProvider` calls the `*Route` composable. Route composables receive navigation as lambdas (`onLeadClick: (Long) -> Unit`) — never a back stack or `NavController`. `hiltViewModel()` comes from `androidx.hilt:hilt-lifecycle-viewmodel-compose`; add `rememberViewModelStoreNavEntryDecorator()` so each entry gets its own ViewModel scope. Bottom sheets/dialogs (e.g. `PostCallDispositionBottomSheet`) use Nav3 scene strategies (`bottomsheet` / `dialog` recipes).

```kotlin
@Composable
fun CampaignListRoute(
    onCampaignClick: (String) -> Unit,
    viewModel: CampaignListViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    CampaignListScreen(
        uiState = uiState,
        onRefresh = viewModel::refresh,
        onCampaignClick = onCampaignClick,
    )
}
```

## 2. State Hoisting & Remembering State

- **Hoist state to the lowest common ancestor** that reads or writes it. Keep pure UI state (e.g. expanded dropdowns, scroll state via `rememberLazyListState()`) in Compose or a plain UI state holder; keep business state in the `ViewModel`.
- Use `rememberSaveable` for user-entered UI state that must survive configuration changes and process death (e.g. filter chips, tab index, search text if not already in `SavedStateHandle`).
- Never call `collectAsState()` in Android Compose UI—always use `collectAsStateWithLifecycle()` from `androidx.lifecycle:lifecycle-runtime-compose` so collection pauses in background.

## 3. Side Effects Discipline

- **`LaunchedEffect(key)`:** Trigger suspend work tied to composition lifecycle (e.g., collecting one-off `SharedFlow` events with `LocalLifecycleOwner.current.repeatOnLifecycle(Lifecycle.State.STARTED)`). Never launch coroutines directly during composition.
- **`DisposableEffect(key)`:** Register and clean up listeners/players (`Media3 ExoPlayer` release on dismiss in `RecordingPlayerDialog`, lifecycle observers). Always provide `onDispose { ... }`.
- **`rememberUpdatedState`:** Capture the latest callback inside long-lived `LaunchedEffect` / `DisposableEffect` blocks without restarting the effect.
- **Never mutate `ViewModel` or `MutableState` directly inside the composable body**—only inside callbacks (`onClick`, `onValueChange`) or effect blocks.

## 4. Lists, Performance & Modifiers

- Always supply stable, unique `key = { item -> item.id }` and `contentType = { ... }` in `LazyColumn` / `LazyRow` items (lead lists, campaign cards, live agent status boards, call history timelines).
- Every public composable must accept `modifier: Modifier = Modifier` as its first optional parameter, and apply it only to the root layout node.
- Pass `Modifier` into `Scaffold` and respect `innerPadding` (plus `imePadding()` for forms/bottom sheets). See the `edge-to-edge` and `jetpack-compose-performance` skills for insets and stability details.

## 5. Material 3 & Design System (`AKClinicsTheme`)

- Reuse shared components from `core/designsystem`: `LoadingView`, `EmptyStateView`, `ErrorRetryBanner`, `StatusPillBadge`, and `ConfirmationDialog` instead of duplicating loading/error/badge UI per screen.
- Use Material 3 `MaterialTheme.colorScheme` and `MaterialTheme.typography` tokens, plus semantic status tokens (`StatusOnlineGreen`, `StatusOnCallBlue`, `StatusIdleAmber`, `StatusOfflineGrey`, `HighValueGold`, `ErrorRed`).
- Provide `@Preview` functions with static sample data (never pass a `ViewModel` to a `@Preview` composable).

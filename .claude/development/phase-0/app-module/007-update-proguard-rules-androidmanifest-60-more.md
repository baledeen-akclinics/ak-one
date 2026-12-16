# Update proguard-rules, AndroidManifest (+60 more)

- **Phase / Pass:** `phase-0` (General)
- **Feature / Module:** `app-module`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T12:03:58.391Z

## Description
Update proguard-rules, AndroidManifest (+60 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-0` / `app-module` per `.claude/harness/harness.md`.
- **Change Footprint:** 21 file(s) (19 added, 2 modified).
- **Key Symbols Touched:** `DeviceSetupRepositoryImpl`, `sessionManager`, `current`, `settings`, `selectCompanySim`, `setAllFilesAccessSkipped`, `SyncStatusRepositoryImpl`, `callLogDao`, `recordingDao`, `dispatchers`, `pendingSyncCounts`, `SimCard`

## Flow Diagram
```mermaid
flowchart LR
    UI["Compose UI Layer"]
    VM["ViewModel (StateFlow)"]
    DOM["Domain / UseCases"]
    UI --> VM
    VM --> DOM
```

## Key Code Snippet (`app/src/main/kotlin/com/akclinics/dialer/data/repository/DeviceSetupRepositoryImpl.kt`)
```kotlin
class DeviceSetupRepositoryImpl @Inject constructor(
    private val sessionManager: SecureSessionManager,
) : DeviceSetupRepository {
    override suspend fun current(): DeviceSetup {
        val settings = sessionManager.deviceSettings.first()
        return DeviceSetup(
            selectedSimSubscriptionId = settings.selectedSimSubscriptionId,
            allFilesAccessSkipped = settings.allFilesAccessSkipped,
        )
    }
    override suspend fun selectCompanySim(subscriptionId: Int) {
        sessionManager.setSelectedSimSubscriptionId(subscriptionId)
```

## Changed Files
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/data/repository/DeviceSetupRepositoryImpl.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/domain/model/DeviceSetupModels.kt`
- `[M]` `app/src/main/kotlin/com/akclinics/dialer/domain/model/DomainError.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/domain/model/DomainResult.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/domain/repository/DeviceSetupRepository.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/domain/usecase/EvaluateOnboardingUseCase.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/domain/usecase/UserRoleMapper.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/domain/usecase/ValidateLoginInputUseCase.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/AppViewModel.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/common/ComingSoonScreen.kt`
- `[A]` `app/src/main/res/drawable/ic_check_circle.xml`
- `[A]` `app/src/main/res/drawable/ic_tab_call_review.xml`
- `[A]` `app/src/main/res/drawable/ic_tab_live_board.xml`
- `[A]` `app/src/main/res/drawable/ic_tab_performance.xml`
- `[A]` `app/src/main/res/drawable/ic_tab_queue.xml`
- `[A]` `app/src/main/res/drawable/ic_tab_settings.xml`
- `[A]` `app/src/main/res/drawable/ic_tab_team_kpis.xml`
- `[A]` `app/src/main/res/drawable/ic_tab_today_calling.xml`
- `[A]` `app/src/main/res/drawable/ic_visibility.xml`
- `[A]` `app/src/main/res/drawable/ic_visibility_off.xml`
- `[M]` `app/src/main/res/values/strings.xml`

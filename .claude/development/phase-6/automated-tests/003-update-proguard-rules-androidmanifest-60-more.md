# Update proguard-rules, AndroidManifest (+60 more)

- **Phase / Pass:** `phase-6` (Pass 6.2)
- **Feature / Module:** `automated-tests`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T12:03:58.391Z

## Description
Update proguard-rules, AndroidManifest (+60 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-6` / `automated-tests` per `.claude/harness/harness.md`.
- **Change Footprint:** 6 file(s) (6 added).
- **Key Symbols Touched:** `EvaluateOnboardingUseCaseTest`, `granted`, `sims`, `setup`, `useCase`, `isGranted`, `activeSimCards`, `current`, `selectCompanySim`, `setAllFilesAccessSkipped`, `everythingGrantedAndSimChosen_isComplete`, `status`

## Flow Diagram
```mermaid
flowchart LR
    A["Commit Change"] --> B["automated-tests"]
    B --> C["EvaluateOnboardingUseCaseTest.kt, UserRoleMapperTest.kt, ValidateLoginInputUseCaseTest.kt"]
```

## Key Code Snippet (`app/src/test/kotlin/com/akclinics/dialer/domain/usecase/EvaluateOnboardingUseCaseTest.kt`)
```kotlin
class EvaluateOnboardingUseCaseTest {
    private val granted = OnboardingRequirement.entries.toMutableSet()
    private var sims = listOf(SimCard(7, 0, "Jio", null, null), SimCard(9, 1, "Airtel", null, null))
    private var setup = DeviceSetup(selectedSimSubscriptionId = 7, allFilesAccessSkipped = false)
    private val useCase = EvaluateOnboardingUseCase(
        permissionStatus = object : PermissionStatusRepository {
            override suspend fun isGranted(requirement: OnboardingRequirement) = requirement in granted
        },
        simCards = object : SimCardRepository {
            override suspend fun activeSimCards() = sims
        },
        deviceSetup = object : DeviceSetupRepository {
```

## Changed Files
- `[A]` `app/src/test/kotlin/com/akclinics/dialer/domain/usecase/EvaluateOnboardingUseCaseTest.kt`
- `[A]` `app/src/test/kotlin/com/akclinics/dialer/domain/usecase/UserRoleMapperTest.kt`
- `[A]` `app/src/test/kotlin/com/akclinics/dialer/domain/usecase/ValidateLoginInputUseCaseTest.kt`
- `[A]` `app/src/test/kotlin/com/akclinics/dialer/testutil/FakeAuthRepository.kt`
- `[A]` `app/src/test/kotlin/com/akclinics/dialer/testutil/InMemoryDataStore.kt`
- `[A]` `app/src/test/kotlin/com/akclinics/dialer/testutil/MainDispatcherRule.kt`

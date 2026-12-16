# Update build.gradle, proguard-rules (+77 more)

- **Phase / Pass:** `phase-1` (Phase 1)
- **Feature / Module:** `campaigns-sim-dialer`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T11:30:35.875Z

## Description
Update build.gradle, proguard-rules (+77 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-1` / `campaigns-sim-dialer` per `.claude/harness/harness.md`.
- **Change Footprint:** 3 file(s) (3 added).
- **Key Symbols Touched:** `LeadStatusColor`, `fromCrm`, `PillColors`, `ext`, `primary`, `LeadDao`, `observeDump1`, `observeById`, `findByPhoneLast10`, `upsertAll`, `clearDump1Membership`, `replaceDump1`

## Flow Diagram
```mermaid
flowchart LR
    A["Commit Change"] --> B["campaigns-sim-dialer"]
    B --> C["LeadStatusColor.kt, LeadDao.kt, LeadEntity.kt"]
```

## Key Code Snippet (`app/src/main/kotlin/com/akclinics/dialer/core/designsystem/LeadStatusColor.kt`)
```kotlin
enum class LeadStatusColor {
    PRIMARY, SUCCESS, INFO, WARNING, DANGER, SECONDARY, UNKNOWN;
    companion object {
        /** Pure mapping from the CRM string; never compare strings in Composables. */
        fun fromCrm(value: String?): LeadStatusColor =
            entries.firstOrNull { it != UNKNOWN && it.name.equals(value?.trim(), ignoreCase = true) } ?: UNKNOWN
    }
}
@Immutable
data class PillColors(val content: Color, val container: Color)
/** Pill text and background for a CRM grade (`DESIGN_SYSTEM.md` §4). */
@Composable
```

## Changed Files
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/designsystem/LeadStatusColor.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/data/local/dao/LeadDao.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/data/local/entity/LeadEntity.kt`

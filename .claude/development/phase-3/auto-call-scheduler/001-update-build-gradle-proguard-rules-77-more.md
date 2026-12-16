# Update build.gradle, proguard-rules (+77 more)

- **Phase / Pass:** `phase-3` (Phase 3)
- **Feature / Module:** `auto-call-scheduler`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T11:30:35.875Z

## Description
Update build.gradle, proguard-rules (+77 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-3` / `auto-call-scheduler` per `.claude/harness/harness.md`.
- **Change Footprint:** 2 file(s) (2 added).
- **Key Symbols Touched:** `SchedulerDao`, `observeByStatus`, `upsertAll`, `deleteById`, `QueueType`, `QueueItemStatus`, `FollowUpStatus`

## Flow Diagram
```mermaid
flowchart LR
    DOM["Domain / UseCases"]
    BG["Telephony / Scheduler / Worker"]
    DB["Room Local DB"]
    DOM --> BG
    BG --> DB
```

## Key Code Snippet (`app/src/main/kotlin/com/akclinics/dialer/data/local/dao/SchedulerDao.kt`)
```kotlin
@Dao
interface SchedulerDao {
    @Query("SELECT * FROM scheduled_calls WHERE status = :status ORDER BY sequence_order ASC")
    fun observeByStatus(status: QueueItemStatus): Flow<List<ScheduledCallEntity>>
    @Upsert
    suspend fun upsertAll(items: List<ScheduledCallEntity>)
    @Query("DELETE FROM scheduled_calls WHERE id = :id")
    suspend fun deleteById(id: Long)
}
```

## Changed Files
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/data/local/dao/SchedulerDao.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/domain/model/SchedulerEnums.kt`

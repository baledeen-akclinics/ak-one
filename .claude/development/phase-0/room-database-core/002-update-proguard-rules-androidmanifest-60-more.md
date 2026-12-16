# Update proguard-rules, AndroidManifest (+60 more)

- **Phase / Pass:** `phase-0` (Pass 0.1)
- **Feature / Module:** `room-database-core`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T12:03:58.391Z

## Description
Update proguard-rules, AndroidManifest (+60 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-0` / `room-database-core` per `.claude/harness/harness.md`.
- **Change Footprint:** 2 file(s) (1 added, 1 modified).
- **Key Symbols Touched:** `LocalDataCleaner`, `clearAll`, `RoomLocalDataCleaner`, `database`, `dispatchers`, `countUnsyncedForms`

## Flow Diagram
```mermaid
flowchart LR
    A["Commit Change"] --> B["room-database-core"]
    B --> C["LocalDataCleaner.kt, CallLogDao.kt"]
```

## Key Code Snippet (`app/src/main/kotlin/com/akclinics/dialer/data/local/LocalDataCleaner.kt`)
```kotlin
interface LocalDataCleaner {
    suspend fun clearAll()
}
class RoomLocalDataCleaner @Inject constructor(
    private val database: DialerDatabase,
    private val dispatchers: DispatcherProvider,
) : LocalDataCleaner {
    override suspend fun clearAll() {
        withContext(dispatchers.io) { database.clearAllTables() }
    }
}
```

## Changed Files
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/data/local/LocalDataCleaner.kt`
- `[M]` `app/src/main/kotlin/com/akclinics/dialer/data/local/dao/CallLogDao.kt`

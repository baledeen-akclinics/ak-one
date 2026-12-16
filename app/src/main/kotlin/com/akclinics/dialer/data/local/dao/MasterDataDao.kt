package com.akclinics.dialer.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import com.akclinics.dialer.data.local.entity.CountryEntity
import com.akclinics.dialer.data.local.entity.LeadStatusEntity
import com.akclinics.dialer.data.local.entity.ProcedureCategoryEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface MasterDataDao {

    @Query("SELECT * FROM lead_statuses ORDER BY sort_index ASC")
    fun observeLeadStatuses(): Flow<List<LeadStatusEntity>>

    @Query("SELECT * FROM procedure_categories ORDER BY name ASC")
    fun observeProcedureCategories(): Flow<List<ProcedureCategoryEntity>>

    @Query("SELECT * FROM countries ORDER BY name ASC")
    fun observeCountries(): Flow<List<CountryEntity>>

    @Transaction
    suspend fun replaceLeadStatuses(statuses: List<LeadStatusEntity>) {
        deleteLeadStatuses()
        insertLeadStatuses(statuses)
    }

    @Transaction
    suspend fun replaceProcedureCategories(categories: List<ProcedureCategoryEntity>) {
        deleteProcedureCategories()
        insertProcedureCategories(categories)
    }

    @Transaction
    suspend fun replaceCountries(countries: List<CountryEntity>) {
        deleteCountries()
        insertCountries(countries)
    }

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertLeadStatuses(statuses: List<LeadStatusEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertProcedureCategories(categories: List<ProcedureCategoryEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertCountries(countries: List<CountryEntity>)

    @Query("DELETE FROM lead_statuses")
    suspend fun deleteLeadStatuses()

    @Query("DELETE FROM procedure_categories")
    suspend fun deleteProcedureCategories()

    @Query("DELETE FROM countries")
    suspend fun deleteCountries()
}

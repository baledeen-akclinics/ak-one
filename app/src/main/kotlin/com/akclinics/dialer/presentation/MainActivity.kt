package com.akclinics.dialer.presentation

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.akclinics.dialer.core.designsystem.AKClinicsTheme
import com.akclinics.dialer.presentation.navigation.AppNavHost
import dagger.hilt.android.AndroidEntryPoint

/** Single activity. `dispatchTouchEvent` presence tracking is added in Pass 4.2. */
@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            AKClinicsTheme {
                AppNavHost()
            }
        }
    }
}

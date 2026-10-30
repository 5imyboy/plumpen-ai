package com.plumpen.ai

import android.graphics.Color
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // --bg in src/index.css. The app has one light theme, so the bars stay
    // light with dark icons even when the phone is in dark mode.
    val background = Color.parseColor("#fdf6f5")
    val bars = SystemBarStyle.light(background, background)
    enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
    super.onCreate(savedInstanceState)

    // Android draws the app behind the status bar, notch, home bar and keyboard.
    // Shrink the web view to the space between them; the window background shows
    // in the gaps.
    window.decorView.setBackgroundColor(background)
    ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content)) { view, insets ->
      val covered = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.ime()
      )
      view.setPadding(covered.left, covered.top, covered.right, covered.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }
}

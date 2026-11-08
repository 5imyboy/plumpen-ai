package com.plumpen.ai

import android.graphics.Color
import android.os.Bundle
import android.os.SystemClock
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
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

    // Back first closes the panel on top (src/hooks/useCloseOnBack.ts). With none
    // open it would leave the app, so it asks for a second press first. Tauri's own
    // back handler passes the press on to this one when there is no page to go back to.
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      private var lastPress = 0L
      private var toast: Toast? = null

      override fun handleOnBackPressed() {
        val view = webView ?: return backOrAsk()
        // The page answers "true" if it closed something.
        view.evaluateJavascript("window.plumpenBack ? window.plumpenBack() : false") { closed ->
          if (closed != "true") backOrAsk()
        }
      }

      private fun backOrAsk() {
        val now = SystemClock.uptimeMillis()
        if (now - lastPress < EXIT_WINDOW_MS) {
          toast?.cancel()
          // Let Android do its normal back action (leave the app).
          isEnabled = false
          onBackPressedDispatcher.onBackPressed()
          isEnabled = true
        } else {
          lastPress = now
          toast = Toast.makeText(this@MainActivity, "Press back again to exit Plumpen", Toast.LENGTH_SHORT)
            .also { it.show() }
        }
      }
    })
  }

  private var webView: WebView? = null

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    this.webView = webView
  }

  private companion object {
    // About as long as a short toast stays on screen.
    const val EXIT_WINDOW_MS = 2000L
  }
}

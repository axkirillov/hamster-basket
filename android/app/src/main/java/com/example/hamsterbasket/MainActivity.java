package com.example.hamsterbasket;

import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.ViewGroup;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    WebView webView = getBridge().getWebView();
    if (webView != null) {
      // The page uses this for the version/update entry in the footer.
      webView.addJavascriptInterface(new Updater.Bridge(this), "HamsterBasket");
      // Capacitor's edge-to-edge handler only accounts for system bars. On Android 15+ the window
      // is not resized for the soft keyboard either, so apply the IME inset ourselves to keep the
      // bottom of the page (input field, newest entries) above the keyboard.
      applyKeyboardInsets(webView);
    }

    // At most once a day, and never a dialog unless there is something to install.
    Updater.checkOnLaunch(this);
  }

  private void applyKeyboardInsets(WebView webView) {
    if (!isEdgeToEdge()) return;

    ViewCompat.setOnApplyWindowInsetsListener(webView, (view, windowInsets) -> {
      Insets bars = windowInsets.getInsets(
          WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
      Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
      ViewGroup.MarginLayoutParams params = (ViewGroup.MarginLayoutParams) view.getLayoutParams();
      params.leftMargin = bars.left;
      params.rightMargin = bars.right;
      params.topMargin = bars.top;
      params.bottomMargin = Math.max(bars.bottom, ime.bottom);
      view.setLayoutParams(params);
      // Don't pass the insets on to the WebView's children.
      return WindowInsetsCompat.CONSUMED;
    });
    ViewCompat.requestApplyInsets(webView);
  }

  /** Same check Capacitor uses for its auto edge-to-edge margins. */
  private boolean isEdgeToEdge() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) return false;
    TypedValue value = new TypedValue();
    boolean foundOptOut =
        getTheme().resolveAttribute(android.R.attr.windowOptOutEdgeToEdgeEnforcement, value, true);
    boolean optOutValue = value.data != 0;
    return !(foundOptOut && optOutValue);
  }

  @Override
  public void onResume() {
    super.onResume();
    // Returning from the "install unknown apps" settings screen is how a pending update proceeds.
    Updater.resumePendingInstall(this);
  }
}

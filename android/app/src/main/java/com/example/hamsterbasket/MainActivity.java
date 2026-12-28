package com.example.hamsterbasket;

import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    WebView webView = getBridge().getWebView();
    if (webView != null) {
      // The page uses this for the version/update entry in the footer.
      webView.addJavascriptInterface(new Updater.Bridge(this), "HamsterBasket");
    }

    // At most once a day, and never a dialog unless there is something to install.
    Updater.checkOnLaunch(this);
  }

  @Override
  public void onResume() {
    super.onResume();
    // Returning from the "install unknown apps" settings screen is how a pending update proceeds.
    Updater.resumePendingInstall(this);
  }
}

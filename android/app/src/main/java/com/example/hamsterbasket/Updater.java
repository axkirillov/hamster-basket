package com.example.hamsterbasket;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Updates the app from GitHub Releases: once a day on launch (and on demand from the footer), ask
 * for the latest release, offer it, download the APK and hand it to the system installer.
 */
public final class Updater {

  private static final String PREFS = "hamster-basket-updates";
  private static final String LAST_CHECK = "last_check";
  private static final String SKIPPED = "skipped_version";
  private static final String PENDING = "pending_install";

  private static final String RELEASE_API =
      "https://api.github.com/repos/axkirillov/hamster-basket/releases/latest";
  private static final String RELEASE_LATEST_PAGE =
      "https://github.com/axkirillov/hamster-basket/releases/latest";
  private static final String RELEASE_PAGE =
      "https://github.com/axkirillov/hamster-basket/releases";

  private static final long CHECK_INTERVAL_MS = 24L * 60 * 60 * 1000;
  private static final int CHECK_TIMEOUT_MS = 15000;
  private static final int DOWNLOAD_TIMEOUT_MS = 60000;

  private Updater() {}

  // -------------------------------------------------------------------------
  // Checking
  // -------------------------------------------------------------------------

  /** Once a day, quietly. A failed check is not worth a dialog; the footer button retries. */
  public static void checkOnLaunch(Activity activity) {
    SharedPreferences preferences = preferences(activity);
    long now = System.currentTimeMillis();
    if (now - preferences.getLong(LAST_CHECK, 0) < CHECK_INTERVAL_MS) return;
    // Recorded before the request: being offline should not mean a check on every launch.
    preferences.edit().putLong(LAST_CHECK, now).apply();
    check(activity, false);
  }

  /** {@code manual} is the difference between a dialog and a toast: silence is only polite unsolicited. */
  public static void check(final Activity activity, final boolean manual) {
    final String installed = installedVersion(activity);
    new Thread(
            new Runnable() {
              @Override
              public void run() {
                Update.Release release = null;
                String failure = null;
                try {
                  Http.Response response =
                      Http.get(
                          RELEASE_API,
                          Http.headers(
                              "User-Agent", "HamsterBasket/" + installed,
                              "Accept", "application/vnd.github+json"),
                          CHECK_TIMEOUT_MS);
                  release = Update.parse(response.text());
                } catch (IOException offline) {
                  failure = offline.getMessage();
                }
                if (release == null) {
                  // api.github.com can be blocked, rate-limited or DNS-broken on mobile
                  // networks while github.com itself works. The release page redirects to
                  // /releases/tag/<version>, which is enough to find the APK.
                  try {
                    Http.Response page =
                        Http.get(
                            RELEASE_LATEST_PAGE,
                            Http.headers(
                                "User-Agent", "HamsterBasket/" + installed,
                                "Accept", "text/html"),
                            CHECK_TIMEOUT_MS);
                    Update.Release fallback = Update.fromReleasePageUrl(page.finalUrl);
                    if (fallback != null) {
                      release = fallback;
                      failure = null;
                    }
                  } catch (IOException alsoOffline) {
                    if (failure == null) failure = alsoOffline.getMessage();
                  }
                }
                final Update.Release found = release;
                final String problem = failure;
                activity.runOnUiThread(
                    new Runnable() {
                      @Override
                      public void run() {
                        report(activity, installed, found, problem, manual);
                      }
                    });
              }
            },
            "hamster-basket-update-check")
        .start();
  }

  private static void report(
      Activity activity,
      String installed,
      Update.Release release,
      String failure,
      boolean manual) {
    if (activity.isFinishing() || activity.isDestroyed()) return;
    if (release == null) {
      if (manual) {
        toast(
            activity,
            failure == null
                ? "No release information found."
                : "Update check failed: " + failure);
      }
      return;
    }
    if (!Update.isNewer(release.version, installed)) {
      if (manual) toast(activity, "Hamster Basket " + installed + " is up to date.");
      return;
    }
    // A version the user waved away is not offered again on its own.
    if (!manual && release.version.equals(preferences(activity).getString(SKIPPED, ""))) return;
    offer(activity, installed, release);
  }

  private static void offer(final Activity activity, String installed, final Update.Release release) {
    new AlertDialog.Builder(activity)
        .setTitle("Update available")
        .setMessage(
            "Hamster Basket "
                + release.version
                + " is available. Installed is "
                + installed
                + ".\n\nYour lists stay intact when updating.")
        .setPositiveButton(
            "Install",
            new DialogInterface.OnClickListener() {
              @Override
              public void onClick(DialogInterface dialog, int which) {
                download(activity, release);
              }
            })
        .setNeutralButton(
            "Skip",
            new DialogInterface.OnClickListener() {
              @Override
              public void onClick(DialogInterface dialog, int which) {
                preferences(activity).edit().putString(SKIPPED, release.version).apply();
              }
            })
        .setNegativeButton("Later", null)
        .show();
  }

  // -------------------------------------------------------------------------
  // Downloading and installing
  // -------------------------------------------------------------------------

  private static void download(final Activity activity, final Update.Release release) {
    // A spinner rather than a progress bar — one small file, and ProgressDialog is deprecated.
    final ProgressBar spinner = new ProgressBar(activity);
    spinner.setIndeterminate(true);
    final AtomicBoolean cancelled = new AtomicBoolean(false);
    final AlertDialog progress =
        new AlertDialog.Builder(activity)
            .setTitle("Downloading update")
            .setMessage("Hamster Basket " + release.version)
            .setView(padded(activity, spinner))
            .setNegativeButton(
                "Cancel",
                new DialogInterface.OnClickListener() {
                  @Override
                  public void onClick(DialogInterface dialog, int which) {
                    cancelled.set(true);
                  }
                })
            .create();
    progress.show();

    new Thread(
            new Runnable() {
              @Override
              public void run() {
                final File target = new File(directory(activity), release.fileName());
                String failure = null;
                try {
                  byte[] apk =
                      Http.get(
                              release.apkUrl,
                              Http.headers("User-Agent", "HamsterBasket", "Accept", "application/octet-stream"),
                              DOWNLOAD_TIMEOUT_MS)
                          .body;
                  // The API told us how big the asset is; a short answer is a broken answer.
                  if (release.apkSize > 0 && apk.length != release.apkSize) {
                    throw new IOException(
                        "incomplete download (" + apk.length + " of " + release.apkSize + " bytes)");
                  }
                  if (!cancelled.get()) {
                    target.getParentFile().mkdirs();
                    FileOutputStream out = new FileOutputStream(target);
                    try {
                      out.write(apk);
                    } finally {
                      out.close();
                    }
                  }
                } catch (IOException failed) {
                  failure = failed.getMessage();
                }
                final String problem = failure;
                activity.runOnUiThread(
                    new Runnable() {
                      @Override
                      public void run() {
                        progress.dismiss();
                        if (activity.isFinishing() || activity.isDestroyed()) return;
                        if (cancelled.get()) return;
                        if (problem != null) {
                          toast(activity, "Download failed: " + problem);
                          return;
                        }
                        install(activity, target);
                      }
                    });
              }
            },
            "hamster-basket-update-download")
        .start();
  }

  /** {@code setView} gives the view no breathing room of its own. */
  private static View padded(Context context, View view) {
    FrameLayout frame = new FrameLayout(context);
    int pad = Math.round(24 * context.getResources().getDisplayMetrics().density);
    frame.setPadding(pad, pad, pad, pad);
    frame.addView(
        view,
        new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.CENTER));
    return frame;
  }

  /**
   * Install, or explain the one setting that stands in the way. From API 26 the installer is
   * simply a no-op until the user grants it, so asking first is the difference between a flow and
   * a dead button.
   */
  private static void install(final Activity activity, final File apk) {
    if (!canInstall(activity)) {
      preferences(activity).edit().putString(PENDING, apk.getAbsolutePath()).apply();
      new AlertDialog.Builder(activity)
          .setTitle("Allow installation")
          .setMessage(
              "Android must allow Hamster Basket to install apps once. After that it continues "
                  + "automatically here.")
          .setPositiveButton(
              "Settings",
              new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                  try {
                    activity.startActivity(
                        new Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + activity.getPackageName())));
                  } catch (RuntimeException noSettings) {
                    // Some builds hide that screen; the release page is the fallback.
                    openExternally(activity, RELEASE_PAGE);
                  }
                }
              })
          .setNegativeButton(
              "Cancel",
              new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                  preferences(activity).edit().remove(PENDING).apply();
                }
              })
          .show();
      return;
    }
    fire(activity, apk);
  }

  /** Called from {@code onResume}: the user may have just granted the permission we sent them for. */
  public static void resumePendingInstall(Activity activity) {
    SharedPreferences preferences = preferences(activity);
    String path = preferences.getString(PENDING, null);
    if (path == null || !canInstall(activity)) return;
    preferences.edit().remove(PENDING).apply();
    File apk = new File(path);
    if (apk.isFile()) fire(activity, apk);
  }

  private static boolean canInstall(Context context) {
    return Build.VERSION.SDK_INT < 26 || context.getPackageManager().canRequestPackageInstalls();
  }

  private static void fire(Activity activity, File apk) {
    Uri uri =
        FileProvider.getUriForFile(
            activity, activity.getPackageName() + ".fileprovider", apk);
    Intent intent = new Intent(Intent.ACTION_VIEW);
    intent.setDataAndType(uri, "application/vnd.android.package-archive");
    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    try {
      activity.startActivity(intent);
    } catch (RuntimeException noInstaller) {
      toast(activity, "No installer found.");
    }
  }

  private static void openExternally(Activity activity, String url) {
    try {
      activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
    } catch (RuntimeException nothingHandlesIt) {
      toast(activity, "No browser found.");
    }
  }

  // -------------------------------------------------------------------------
  // The frontend's side of it
  // -------------------------------------------------------------------------

  /**
   * Exposed to the page as {@code window.HamsterBasket} — present in the app, absent in a browser,
   * which is how the footer decides whether to offer a check at all.
   */
  public static final class Bridge {

    private final Activity activity;

    public Bridge(Activity activity) {
      this.activity = activity;
    }

    /** The installed version, so the footer can say which one is running. */
    @JavascriptInterface
    public String version() {
      return installedVersion(activity);
    }

    /** Called from the page; the bridge thread is not the UI thread. */
    @JavascriptInterface
    public void checkForUpdates() {
      activity.runOnUiThread(
          new Runnable() {
            @Override
            public void run() {
              check(activity, true);
            }
          });
    }
  }

  // -------------------------------------------------------------------------

  public static String installedVersion(Context context) {
    try {
      PackageInfo info =
          context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
      return info.versionName == null ? "0" : info.versionName;
    } catch (PackageManager.NameNotFoundException impossible) {
      return "0";
    }
  }

  private static File directory(Context context) {
    return new File(context.getCacheDir(), "updates");
  }

  private static SharedPreferences preferences(Context context) {
    return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
  }

  private static void toast(Context context, String message) {
    Toast.makeText(context, message, Toast.LENGTH_LONG).show();
  }
}

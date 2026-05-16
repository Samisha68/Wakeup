package expo.modules.nativealarm

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle

/**
 * Thin trampoline launched by the full-screen intent.
 *
 * It shows over the lockscreen and turns the screen on, then immediately
 * forwards into the React Native app via the `wakeup://verify` deep link so
 * expo-router lands on the camera challenge screen. A dedicated activity is
 * needed because the showWhenLocked / turnScreenOn flags can't be applied to
 * Expo's generated MainActivity from a library manifest.
 *
 * The activity itself renders nothing (translucent theme) — the unlock and
 * camera challenge happen in the RN MainActivity that this hands off to.
 */
class AlarmRingActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    }

    val alarmId = intent?.getStringExtra(NativeAlarmModule.EXTRA_ALARM_ID) ?: ""
    val deepLink = Uri.parse("wakeup://verify")
      .buildUpon()
      .appendQueryParameter("alarmId", alarmId)
      .build()

    startActivity(
      Intent(Intent.ACTION_VIEW, deepLink).apply {
        setPackage(packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      }
    )
    finish()
  }
}

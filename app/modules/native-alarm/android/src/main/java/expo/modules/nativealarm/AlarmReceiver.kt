package expo.modules.nativealarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Receives the AlarmManager broadcast at the exact fire time — even if the
 * app is backgrounded or killed — and immediately starts the ringing
 * foreground service.
 *
 * Starting a foreground service from here is allowed on Android 12+ because
 * delivery of an exact alarm grants a short background-start exemption.
 */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != NativeAlarmModule.ACTION_ALARM_FIRE) return

    val serviceIntent = Intent(context, AlarmForegroundService::class.java).apply {
      putExtra(
        NativeAlarmModule.EXTRA_ALARM_ID,
        intent.getStringExtra(NativeAlarmModule.EXTRA_ALARM_ID) ?: ""
      )
      putExtra(
        NativeAlarmModule.EXTRA_LABEL,
        intent.getStringExtra(NativeAlarmModule.EXTRA_LABEL) ?: "Wake up"
      )
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.startForegroundService(serviceIntent)
    } else {
      context.startService(serviceIntent)
    }
  }
}

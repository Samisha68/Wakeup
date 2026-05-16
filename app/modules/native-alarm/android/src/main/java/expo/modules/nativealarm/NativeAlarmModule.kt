package expo.modules.nativealarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * JS bridge for the native Android alarm layer.
 *
 * The actual ringing happens off in [AlarmForegroundService]; this module
 * only schedules/cancels the OS alarm and exposes a kill switch for the
 * service once the user has reached the React Native verify screen.
 */
class NativeAlarmModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val alarmManager: AlarmManager
    get() = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

  override fun definition() = ModuleDefinition {
    Name("NativeAlarm")

    Function("scheduleAlarm") { id: String, triggerAtMs: Double, label: String ->
      scheduleAlarm(id, triggerAtMs.toLong(), label)
    }

    Function("cancelAlarm") { id: String ->
      alarmManager.cancel(firePendingIntent(id, ""))
    }

    Function("stopRinging") {
      context.stopService(Intent(context, AlarmForegroundService::class.java))
    }

    Function("canScheduleExactAlarms") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        alarmManager.canScheduleExactAlarms()
      } else {
        true
      }
    }

    Function("openExactAlarmSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
          data = Uri.parse("package:${context.packageName}")
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
      }
    }
  }

  /** Broadcast delivered to [AlarmReceiver] when the alarm fires. */
  private fun firePendingIntent(id: String, label: String): PendingIntent {
    val intent = Intent(context, AlarmReceiver::class.java).apply {
      action = ACTION_ALARM_FIRE
      putExtra(EXTRA_ALARM_ID, id)
      putExtra(EXTRA_LABEL, label)
    }
    return PendingIntent.getBroadcast(
      context,
      id.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun scheduleAlarm(id: String, triggerAtMs: Long, label: String) {
    // setAlarmClock is the most reliable scheduling API: exact, runs through
    // Doze, surfaces the system alarm icon, and — unlike setExact* — needs no
    // SCHEDULE_EXACT_ALARM grant because it represents a user-visible alarm.
    val showIntent = PendingIntent.getActivity(
      context,
      id.hashCode(),
      Intent(context, AlarmRingActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        .putExtra(EXTRA_ALARM_ID, id),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val info = AlarmManager.AlarmClockInfo(triggerAtMs, showIntent)
    alarmManager.setAlarmClock(info, firePendingIntent(id, label))
  }

  companion object {
    const val ACTION_ALARM_FIRE = "expo.modules.nativealarm.ALARM_FIRE"
    const val EXTRA_ALARM_ID = "alarmId"
    const val EXTRA_LABEL = "label"
  }
}

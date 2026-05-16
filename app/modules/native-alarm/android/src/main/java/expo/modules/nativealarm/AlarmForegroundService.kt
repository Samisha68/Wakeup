package expo.modules.nativealarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import androidx.core.app.NotificationCompat

/**
 * Foreground service that does the actual ringing: a looping alarm tone on
 * the ALARM stream, a strong vibration waveform, a wake lock, and a
 * persistent high-priority notification carrying a full-screen intent.
 *
 * It plays the device's default alarm ringtone — guaranteed loud and always
 * present. The app's chosen custom sound is handled by the React Native
 * verify screen, which calls NativeAlarm.stopRinging() on mount so the two
 * never overlap.
 */
class AlarmForegroundService : Service() {
  private var player: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val alarmId = intent?.getStringExtra(NativeAlarmModule.EXTRA_ALARM_ID) ?: ""
    val label = intent?.getStringExtra(NativeAlarmModule.EXTRA_LABEL) ?: "Wake up"

    acquireWakeLock()
    startInForeground(buildNotification(alarmId, label))
    startRinging()
    startVibration()

    return START_STICKY
  }

  private fun startInForeground(notification: Notification) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    } else {
      startForeground(NOTIF_ID, notification)
    }
  }

  private fun acquireWakeLock() {
    val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "wakeup:alarm").apply {
      // Auto-release after the 5-minute claim window as a safety net so a
      // stuck service can never pin the CPU indefinitely.
      acquire(5 * 60 * 1000L)
    }
  }

  private fun startRinging() {
    val uri = RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
    player = MediaPlayer().apply {
      setDataSource(this@AlarmForegroundService, uri)
      setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
      )
      isLooping = true
      prepare()
      start()
    }
  }

  private fun startVibration() {
    val v = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    vibrator = v
    val pattern = longArrayOf(0, 700, 250, 700, 250, 700)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      v.vibrate(VibrationEffect.createWaveform(pattern, 0))
    } else {
      @Suppress("DEPRECATION")
      v.vibrate(pattern, 0)
    }
  }

  private fun buildNotification(alarmId: String, label: String): Notification {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Wakeup alarm",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        // Sound + vibration are driven by the service, not the channel.
        setSound(null, null)
        enableVibration(false)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      }
      nm.createNotificationChannel(channel)
    }

    val fullScreenIntent = Intent(this, AlarmRingActivity::class.java).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      putExtra(NativeAlarmModule.EXTRA_ALARM_ID, alarmId)
    }
    val fullScreenPi = PendingIntent.getActivity(
      this,
      alarmId.hashCode(),
      fullScreenIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle("Wakeup is ringing")
      .setContentText(label)
      .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setFullScreenIntent(fullScreenPi, true)
      .setContentIntent(fullScreenPi)
      .build()
  }

  override fun onDestroy() {
    super.onDestroy()
    runCatching { player?.stop() }
    runCatching { player?.release() }
    player = null
    runCatching { vibrator?.cancel() }
    vibrator = null
    runCatching { if (wakeLock?.isHeld == true) wakeLock?.release() }
    wakeLock = null
  }

  companion object {
    private const val CHANNEL_ID = "wakeup-native-alarm"
    private const val NOTIF_ID = 4711
  }
}

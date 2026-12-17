import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { OverCamJob } from './types';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureReminderPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('overcam-reminders', {
        name: 'Pending Job Reminders',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    const { status } = await Notifications.getPermissionsAsync();
    if (status === 'granted') return true;
    const req = await Notifications.requestPermissionsAsync();
    return req.status === 'granted';
  } catch {
    return false;
  }
}

/** Schedules (or reschedules) a local reminder notification for an unfinished Pending Truck. */
export async function scheduleJobReminder(job: OverCamJob): Promise<string | null> {
  if (Platform.OS === 'web' || job.status !== 'pending') return null;
  try {
    if (job.notificationId) {
      await Notifications.cancelScheduledNotificationAsync(job.notificationId).catch(() => {});
    }
    const granted = await ensureReminderPermissions();
    if (!granted) return null;

    const elapsedMs = Date.now() - new Date(job.createdAt).getTime();
    const targetMs = job.reminderMinutes * 60 * 1000;
    const remainingSec = Math.max(15, Math.round((targetMs - elapsedMs) / 1000));

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: `⏰ Pending ${job.jobType}: ${job.customerName}`,
        body: `${job.truckPlate ? `${job.truckPlate} · ` : ''}${job.items.length} item(s) — Open OverCam to finish & send.`,
        data: { jobId: job.id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: remainingSec,
        channelId: 'overcam-reminders',
      },
    });
    return id;
  } catch {
    return null;
  }
}

export async function cancelJobReminder(notificationId?: string | null): Promise<void> {
  if (!notificationId || Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // ignore already-fired notifications
  }
}

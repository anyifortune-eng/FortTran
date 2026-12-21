import { useEffect, useRef, useState } from 'react';
import {
  getDeviceState,
  markScheduledFailed,
  removeReminder,
  removeScheduledMessage,
  type MessageReminder,
} from '../lib/deviceStore';
import { sendTextMessage } from '../services/chatService';
import type { ChatMember, PublicProfile } from '../types/chat';

const TICK_MS = 15_000;

/**
 * Sends scheduled messages that are due and surfaces due reminders.
 * Runs only while FortTran is open (free: no paid server or cron needed).
 * Anything that came due while the app was closed runs as soon as it reopens.
 */
export function useBackgroundJobs(profile: PublicProfile | null) {
  const [dueReminders, setDueReminders] = useState<MessageReminder[]>([]);
  const runningRef = useRef(false);

  useEffect(() => {
    if (!profile) return;

    const run = async () => {
      if (runningRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      runningRef.current = true;
      try {
        const now = Date.now();
        const state = getDeviceState();

        for (const job of state.scheduled) {
          if (job.status !== 'pending' || job.sendAtMs > now) continue;
          try {
            await sendTextMessage({
              chatId: job.chatId,
              sender: profile,
              text: job.text,
              members: job.memberUids.map((uid) => ({ uid }) as ChatMember),
              peerUid: job.peerUid || undefined,
            });
            removeScheduledMessage(job.id);
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Could not send';
            // Network hiccups retry on the next tick; permission problems stop.
            if (/permission|denied|not found|blocked/i.test(msg)) {
              markScheduledFailed(job.id, msg);
            }
          }
        }

        const due = state.reminders.filter((r) => r.remindAtMs <= now);
        if (due.length > 0) {
          for (const r of due) {
            removeReminder(r.id);
            try {
              if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                new Notification(`Reminder · ${r.chatTitle}`, { body: r.preview, tag: r.id });
              }
            } catch {
              // Some mobile browsers only allow notifications from the service worker.
            }
          }
          setDueReminders((prev) => [...prev, ...due].slice(-5));
        }
      } finally {
        runningRef.current = false;
      }
    };

    void run();
    const id = window.setInterval(() => void run(), TICK_MS);
    const onWake = () => void run();
    window.addEventListener('online', onWake);
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', onWake);
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [profile]);

  const dismissReminder = (id: string) =>
    setDueReminders((prev) => prev.filter((r) => r.id !== id));

  return { dueReminders, dismissReminder };
}

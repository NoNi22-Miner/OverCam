import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { getNextJournalSeq } from './api';
import { currentCameraDeviceKey, loadCameraDeviceKey } from './device';
import { buildJournalPrefix, deriveStaffTag, formatJournalCode, parseJournalSeq } from './journalCode';
import type { Profile } from './types';

const SEQ_KEY_PREFIX = 'overcam:journal-seq:';

function seqStorageKey(userId: string, prefix: string): string {
  return `${SEQ_KEY_PREFIX}${userId}:${prefix}`;
}

export async function resolveJournalIdentity(
  profile: Pick<Profile, 'user_code' | 'username' | 'display_name'> | null | undefined,
  date: Date | string = new Date(),
): Promise<{ staffTag: string; isWeb: boolean; deviceKey: string | null; prefix: string }> {
  const isWeb = Platform.OS === 'web';
  const deviceKey = isWeb ? currentCameraDeviceKey() || (await loadCameraDeviceKey()) : currentCameraDeviceKey();
  const staffTag = deriveStaffTag({
    userCode: profile?.user_code,
    username: profile?.username,
    displayName: profile?.display_name,
  });
  const prefix = buildJournalPrefix({ date, staffTag, isWeb, deviceKey });
  return { staffTag, isWeb, deviceKey, prefix };
}

/** Seeds the local per-day counter from `max(local_seq, local_jobs_max, server_max + 1)` without decreasing it. */
export async function seedJournalPrefixCounter(opts: {
  userId: string;
  profile: Pick<Profile, 'user_code' | 'username' | 'display_name'> | null | undefined;
  existingJournalCodes?: (string | null | undefined)[];
  date?: Date | string;
}): Promise<{ prefix: string; nextSeq: number }> {
  const { prefix } = await resolveJournalIdentity(opts.profile, opts.date);
  const key = seqStorageKey(opts.userId, prefix);
  let storedLast = 0;
  try {
    const raw = await AsyncStorage.getItem(key);
    storedLast = Math.max(0, Math.floor(Number(raw) || 0));
  } catch {
    storedLast = 0;
  }

  let localJobsMax = 0;
  for (const code of opts.existingJournalCodes ?? []) {
    const seq = parseJournalSeq(code, prefix);
    if (seq > localJobsMax) localJobsMax = seq;
  }

  let serverNext = 1;
  try {
    const fetched = await Promise.race<number>([
      getNextJournalSeq(prefix),
      new Promise<number>((resolve) => setTimeout(() => resolve(1), 1200)),
    ]);
    if (Number.isFinite(fetched) && fetched >= 1) serverNext = Math.floor(fetched);
  } catch {
    serverNext = 1;
  }

  const minNext = Math.max(storedLast + 1, localJobsMax + 1, serverNext);
  const persistedLast = Math.max(storedLast, minNext - 1);
  if (persistedLast > storedLast) {
    await AsyncStorage.setItem(key, String(persistedLast)).catch(() => {});
  }
  return { prefix, nextSeq: minNext };
}

/** Allocates and persists the next unbroken daily `journal_code` (e.g. "DJ261219STF0201" or "DJ261219STF02W7A01"). */
export async function allocateJournalCode(opts: {
  userId: string;
  profile: Pick<Profile, 'user_code' | 'username' | 'display_name'> | null | undefined;
  existingJournalCodes?: (string | null | undefined)[];
  date?: Date | string;
}): Promise<{ journalCode: string; prefix: string; seq: number }> {
  const { staffTag, isWeb, deviceKey, prefix } = await resolveJournalIdentity(opts.profile, opts.date);
  const { nextSeq } = await seedJournalPrefixCounter({
    userId: opts.userId,
    profile: opts.profile,
    existingJournalCodes: opts.existingJournalCodes,
    date: opts.date,
  });

  const key = seqStorageKey(opts.userId, prefix);
  await AsyncStorage.setItem(key, String(nextSeq)).catch(() => {});

  const journalCode = formatJournalCode({
    date: opts.date,
    staffTag,
    isWeb,
    deviceKey,
    seq: nextSeq,
  });

  return { journalCode, prefix, seq: nextSeq };
}

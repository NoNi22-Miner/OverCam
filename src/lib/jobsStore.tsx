import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { recordCameraMovement, saveFinishedJobAudit, uploadPhotoToOwnerDrive } from './api';
import { useAuth } from './auth';
import {
  attachItemToPendingJob,
  buildDriveFolders,
  buildOrderedJobAssets,
  lockFinishedJob,
  makeJobRef,
  removePendingJobItem,
  replacePendingJobPhoto,
  updatePendingJobFields,
  updatePendingJobItem,
} from './jobLogic';
import { cancelJobReminder, scheduleJobReminder } from './reminders';
import type {
  JobItemLine,
  JobPhoto,
  JobType,
  OverCamJob,
} from './types';

type JobsContextValue = {
  jobs: OverCamJob[];
  pendingJobs: OverCamJob[];
  finishedJobs: OverCamJob[];
  syncing: boolean;
  startJob: (input: {
    jobType: JobType;
    locationId: string;
    locationCode: string;
    customerName: string;
    truckPlate: string;
    note: string;
    startPhoto: JobPhoto;
  }) => Promise<OverCamJob>;
  addItemToJob: (jobId: string, item: Omit<JobItemLine, 'id' | 'clientId'>) => Promise<void>;
  adjustPendingJob: (
    jobId: string,
    patch: Partial<Pick<OverCamJob, 'customerName' | 'truckPlate' | 'note' | 'reminderMinutes'>>,
  ) => Promise<void>;
  adjustPendingItem: (
    jobId: string,
    itemId: string,
    patch: Partial<
      Pick<
        JobItemLine,
        'productId' | 'productName' | 'productCode' | 'unit' | 'structured' | 'gradeId' | 'gradeName' | 'qty' | 'action'
      >
    >,
  ) => Promise<void>;
  deletePendingItem: (jobId: string, itemId: string) => Promise<void>;
  swapPendingPhoto: (
    jobId: string,
    target: { kind: 'start' } | { kind: 'finish' } | { kind: 'item'; itemId: string },
    photo: JobPhoto,
  ) => Promise<void>;
  discardPendingJob: (jobId: string) => Promise<void>;
  setStampedPhotosAndFinish: (
    jobId: string,
    stampedMap: { startUri: string; finishUri: string; itemUris: Record<string, string> },
  ) => Promise<OverCamJob>;
  syncAllPendingFinished: () => Promise<void>;
};

const JobsContext = createContext<JobsContextValue | null>(null);

const storageKey = (uid: string) => `overcam:jobs:${uid}`;

export function JobsProvider({ children }: { children: ReactNode }) {
  const { session, profile, online, prefs } = useAuth();
  const [jobs, setJobs] = useState<OverCamJob[]>([]);
  const [syncing, setSyncing] = useState(false);
  const jobsRef = useRef<OverCamJob[]>([]);
  const syncingRef = useRef(false);

  const persist = useCallback(
    async (next: OverCamJob[]) => {
      jobsRef.current = next;
      setJobs(next);
      if (session?.user.id) {
        await AsyncStorage.setItem(storageKey(session.user.id), JSON.stringify(next)).catch(() => {});
      }
    },
    [session?.user.id],
  );

  // Hydrate jobs for signed-in account
  useEffect(() => {
    if (!session?.user.id) {
      jobsRef.current = [];
      setJobs([]);
      return;
    }
    AsyncStorage.getItem(storageKey(session.user.id))
      .then((raw) => {
        const parsed = raw ? (JSON.parse(raw) as OverCamJob[]) : [];
        jobsRef.current = parsed;
        setJobs(parsed);
      })
      .catch(() => {});
  }, [session?.user.id]);

  const syncSingleFinishedJob = useCallback(
    async (job: OverCamJob): Promise<OverCamJob> => {
      if (job.status !== 'finished') return job;

      let updated: OverCamJob = { ...job, lastError: null };
      let allItemsSynced = true;

      // 1. Sync each single-item line idempotently to Stock Oversee (record_camera_movement)
      const nextItems: JobItemLine[] = [];
      for (const it of updated.items) {
        if (it.synced) {
          nextItems.push(it);
          continue;
        }
        try {
          const res = await recordCameraMovement({
            clientId: it.clientId,
            scannedAt: it.photo.capturedAt,
            kind: it.action,
            productId: it.productId,
            gradeId: it.gradeId,
            pickGrade: it.structured,
            qty: it.qty,
            fromLocationId: it.action === 'IN' ? null : it.fromLocationId,
            toLocationId: it.action === 'OUT' ? null : it.action === 'IN' ? it.fromLocationId : it.toLocationId,
            jobRef: updated.jobRef,
            customerName: updated.customerName,
            truckPlate: updated.truckPlate,
            note: updated.note,
          });
          nextItems.push({
            ...it,
            synced: true,
            missingQty: Number(res.missing_qty ?? 0),
            syncError: null,
          });
        } catch (err) {
          allItemsSynced = false;
          const msg = err instanceof Error ? err.message : String(err);
          nextItems.push({ ...it, syncError: msg });
          updated.lastError = msg;
        }
      }
      updated = {
        ...updated,
        items: nextItems,
        syncStatus: allItemsSynced ? 'synced' : 'queued',
      };

      // 2. Upload all ordered stamped photos to Owner's Google Drive via Supabase Edge Function
      if (updated.driveStatus !== 'uploaded') {
        const folders = buildDriveFolders(updated);
        const assets = buildOrderedJobAssets(updated);
        let driveSkipped = false;
        let driveFailed = false;
        let folderUrl = updated.driveFolderUrl ?? null;

        for (const asset of assets) {
          if (asset.photo.driveUrl) continue;
          const localUri = asset.photo.stampedUri || asset.photo.rawUri;
          try {
            let base64: string;
            if (Platform.OS === 'web') {
              const resp = await fetch(localUri);
              const blob = await resp.blob();
              base64 = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onerror = () => reject(new Error('Could not read uploaded photo bytes'));
                reader.onload = () => {
                  const res = String(reader.result ?? '');
                  const idx = res.indexOf('base64,');
                  resolve(idx >= 0 ? res.slice(idx + 7) : res);
                };
                reader.readAsDataURL(blob);
              });
            } else {
              base64 = await FileSystem.readAsStringAsync(localUri, {
                encoding: FileSystem.EncodingType.Base64,
              });
            }
            const up = await uploadPhotoToOwnerDrive({
              monthFolder: folders.monthFolder,
              dayFolder: folders.dayFolder,
              jobFolder: folders.jobFolder,
              fileName: asset.fileName,
              imageBase64: base64,
            });
            if (up.skipped) {
              driveSkipped = true;
              break;
            }
            if (up.folder_url) folderUrl = up.folder_url;
            if (up.web_view_link) {
              if (asset.role === 'start') {
                updated = { ...updated, startPhoto: { ...updated.startPhoto, driveUrl: up.web_view_link } };
              } else if (asset.role === 'finish' && updated.finishPhoto) {
                updated = { ...updated, finishPhoto: { ...updated.finishPhoto, driveUrl: up.web_view_link } };
              } else if (asset.role === 'item' && asset.item) {
                const targetId = asset.item.id;
                updated = {
                  ...updated,
                  items: updated.items.map((x) =>
                    x.id === targetId ? { ...x, photo: { ...x.photo, driveUrl: up.web_view_link } } : x,
                  ),
                };
              }
            }
          } catch {
            driveFailed = true;
          }
        }

        updated = {
          ...updated,
          driveFolderUrl: folderUrl,
          driveStatus: driveSkipped ? 'skipped' : driveFailed ? 'queued' : 'uploaded',
        };
      }

      // 3. Save locked audit trail row in overcam_jobs once movements synced
      if (updated.syncStatus === 'synced') {
        try {
          await saveFinishedJobAudit(updated);
        } catch {
          // Non-fatal: audit row will retry if needed
        }
      }

      return updated;
    },
    [],
  );

  const syncAllPendingFinished = useCallback(async () => {
    if (!online || syncingRef.current || !session?.user.id) return;
    const needsSync = jobsRef.current.some(
      (j) => j.status === 'finished' && (j.syncStatus !== 'synced' || j.driveStatus === 'queued'),
    );
    if (!needsSync) return;

    syncingRef.current = true;
    setSyncing(true);
    try {
      const next: OverCamJob[] = [];
      for (const job of jobsRef.current) {
        if (job.status === 'finished' && (job.syncStatus !== 'synced' || job.driveStatus === 'queued')) {
          next.push(await syncSingleFinishedJob(job));
        } else {
          next.push(job);
        }
      }
      await persist(next);
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [online, session?.user.id, syncSingleFinishedJob, persist]);

  // Auto-sync queued finished jobs whenever connectivity returns
  useEffect(() => {
    if (online && session?.user.id) {
      syncAllPendingFinished();
    }
  }, [online, session?.user.id, syncAllPendingFinished]);

  const startJob = useCallback<JobsContextValue['startJob']>(
    async (input) => {
      const id = Crypto.randomUUID();
      const now = new Date().toISOString();
      const job: OverCamJob = {
        id,
        jobRef: makeJobRef(input.jobType, id),
        jobType: input.jobType,
        status: 'pending',
        locationId: input.locationId,
        locationCode: input.locationCode,
        customerName: input.customerName.trim() || 'Walk-in Customer',
        truckPlate: input.truckPlate.trim(),
        note: input.note.trim(),
        actorId: profile?.id ?? session?.user.id ?? '',
        actorName: profile?.display_name ?? 'Staff',
        createdAt: now,
        finishedAt: null,
        reminderMinutes: prefs.defaultReminderMinutes,
        startPhoto: input.startPhoto,
        items: [],
        finishPhoto: null,
        syncStatus: 'pending',
        driveStatus: 'pending',
      };
      const notifId = await scheduleJobReminder(job);
      const withNotif = { ...job, notificationId: notifId };
      await persist([withNotif, ...jobsRef.current]);
      return withNotif;
    },
    [profile, session?.user.id, prefs.defaultReminderMinutes, persist],
  );

  const addItemToJob = useCallback<JobsContextValue['addItemToJob']>(
    async (jobId, itemInput) => {
      const item: JobItemLine = {
        ...itemInput,
        id: Crypto.randomUUID(),
        clientId: Crypto.randomUUID(),
      };
      const next = jobsRef.current.map((j) => (j.id === jobId ? attachItemToPendingJob(j, item) : j));
      await persist(next);
    },
    [persist],
  );

  const adjustPendingJob = useCallback<JobsContextValue['adjustPendingJob']>(
    async (jobId, patch) => {
      const target = jobsRef.current.find((j) => j.id === jobId);
      if (!target) return;
      let updated = updatePendingJobFields(target, patch);
      if (patch.reminderMinutes !== undefined || patch.customerName !== undefined) {
        const notifId = await scheduleJobReminder(updated);
        updated = { ...updated, notificationId: notifId };
      }
      await persist(jobsRef.current.map((j) => (j.id === jobId ? updated : j)));
    },
    [persist],
  );

  const adjustPendingItem = useCallback<JobsContextValue['adjustPendingItem']>(
    async (jobId, itemId, patch) => {
      const next = jobsRef.current.map((j) => (j.id === jobId ? updatePendingJobItem(j, itemId, patch) : j));
      await persist(next);
    },
    [persist],
  );

  const deletePendingItem = useCallback<JobsContextValue['deletePendingItem']>(
    async (jobId, itemId) => {
      const next = jobsRef.current.map((j) => (j.id === jobId ? removePendingJobItem(j, itemId) : j));
      await persist(next);
    },
    [persist],
  );

  const swapPendingPhoto = useCallback<JobsContextValue['swapPendingPhoto']>(
    async (jobId, target, photo) => {
      const next = jobsRef.current.map((j) => (j.id === jobId ? replacePendingJobPhoto(j, target, photo) : j));
      await persist(next);
    },
    [persist],
  );

  const discardPendingJob = useCallback<JobsContextValue['discardPendingJob']>(
    async (jobId) => {
      const target = jobsRef.current.find((j) => j.id === jobId);
      if (!target || target.status === 'finished') return;
      await cancelJobReminder(target.notificationId);
      await persist(jobsRef.current.filter((j) => j.id !== jobId));
    },
    [persist],
  );

  const setStampedPhotosAndFinish = useCallback<JobsContextValue['setStampedPhotosAndFinish']>(
    async (jobId, stampedMap) => {
      const target = jobsRef.current.find((j) => j.id === jobId);
      if (!target) throw new Error('Job not found');
      await cancelJobReminder(target.notificationId);

      const withStamps: OverCamJob = {
        ...target,
        startPhoto: { ...target.startPhoto, stampedUri: stampedMap.startUri },
        finishPhoto: target.finishPhoto
          ? { ...target.finishPhoto, stampedUri: stampedMap.finishUri }
          : null,
        items: target.items.map((it) => ({
          ...it,
          photo: { ...it.photo, stampedUri: stampedMap.itemUris[it.id] || it.photo.stampedUri || it.photo.rawUri },
        })),
      };

      let locked = lockFinishedJob(withStamps, new Date().toISOString());
      await persist(jobsRef.current.map((j) => (j.id === jobId ? locked : j)));

      if (online) {
        locked = await syncSingleFinishedJob(locked);
        await persist(jobsRef.current.map((j) => (j.id === jobId ? locked : j)));
      }
      return locked;
    },
    [online, persist, syncSingleFinishedJob],
  );

  const pendingJobs = jobs.filter((j) => j.status === 'pending');
  const finishedJobs = jobs.filter((j) => j.status === 'finished');

  return (
    <JobsContext.Provider
      value={{
        jobs,
        pendingJobs,
        finishedJobs,
        syncing,
        startJob,
        addItemToJob,
        adjustPendingJob,
        adjustPendingItem,
        deletePendingItem,
        swapPendingPhoto,
        discardPendingJob,
        setStampedPhotosAndFinish,
        syncAllPendingFinished,
      }}
    >
      {children}
    </JobsContext.Provider>
  );
}

export function useJobs() {
  const ctx = useContext(JobsContext);
  if (!ctx) throw new Error('useJobs must be used inside JobsProvider');
  return ctx;
}

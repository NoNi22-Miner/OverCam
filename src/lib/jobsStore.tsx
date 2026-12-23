import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import {
  recordCameraMovement,
  upsertDriveMedia,
  upsertOvercamJob,
  uploadPhotoToOwnerDrive,
} from './api';
import { useAuth } from './auth';
import {
  applyServerJournalCode,
  attachItemToPendingJob,
  buildDriveFolders,
  buildOrderedJobAssets,
  effectiveJobJournalCode,
  lockFinishedJob,
  makeJobRef,
  reindexJobPhotoCodes,
  removePendingJobItem,
  replacePendingJobPhoto,
  updatePendingJobFields,
  updatePendingJobItem,
} from './jobLogic';
import { buildDriveSearchDescription, formatPhotoCode } from './journalCode';
import { allocateJournalCode, seedJournalPrefixCounter } from './journalSeq';
import { cancelJobReminder, scheduleJobReminder } from './reminders';
import type {
  JobItemLine,
  JobPhoto,
  JobType,
  OverCamJob,
} from './types';

function derivedMediaUuid(jobId: string, suffixHex4: string): string {
  const hex = jobId.toLowerCase().replace(/[^0-9a-f]/g, '');
  if (hex.length === 32) {
    const body = `${hex.slice(0, 12)}4${hex.slice(13, 16)}8${hex.slice(17, 28)}${suffixHex4}`;
    return `${body.slice(0, 8)}-${body.slice(8, 12)}-${body.slice(12, 16)}-${body.slice(16, 20)}-${body.slice(20, 32)}`;
  }
  return Crypto.randomUUID();
}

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
    containerNumber?: string;
    truckPlate: string;
    note: string;
    startPhoto: JobPhoto;
  }) => Promise<OverCamJob>;
  addItemToJob: (jobId: string, item: Omit<JobItemLine, 'id' | 'clientId'>) => Promise<void>;
  adjustPendingJob: (
    jobId: string,
    patch: Partial<Pick<OverCamJob, 'customerName' | 'containerNumber' | 'truckPlate' | 'note' | 'reminderMinutes'>>,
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
  syncPendingAnnouncement: (jobId: string) => Promise<void>;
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

  // Hydrate jobs for signed-in account and backfill missing photoCodes on legacy pending/finished jobs
  useEffect(() => {
    if (!session?.user.id) {
      jobsRef.current = [];
      setJobs([]);
      return;
    }
    AsyncStorage.getItem(storageKey(session.user.id))
      .then((raw) => {
        const parsed = (raw ? (JSON.parse(raw) as OverCamJob[]) : []).map((j) =>
          reindexJobPhotoCodes(j),
        );
        jobsRef.current = parsed;
        setJobs(parsed);
        if (online) {
          seedJournalPrefixCounter({
            userId: session.user.id,
            profile,
            existingJournalCodes: parsed.map((j) => j.journalCode),
          }).catch(() => {});
        }
      })
      .catch(() => {});
  }, [session?.user.id, profile, online]);

  const syncSingleFinishedJob = useCallback(
    async (job: OverCamJob): Promise<OverCamJob> => {
      if (job.status !== 'finished') return job;

      let updated: OverCamJob = reindexJobPhotoCodes({ ...job, lastError: null });
      let resolvedJournalCode = effectiveJobJournalCode(updated);

      // 0. Reserve / upsert finished overcam_jobs first so any offline collision gets resolved (e.g. R2)
      // before recording movements and uploading Drive files (stock sync continues regardless if transient failure).
      try {
        const auditRes = await upsertOvercamJob(updated);
        if (auditRes.journal_code && auditRes.journal_code !== resolvedJournalCode) {
          resolvedJournalCode = auditRes.journal_code;
          updated = applyServerJournalCode(updated, resolvedJournalCode);
        }
      } catch {
        // Never block stock sync if audit row reserve transiently fails; retry at end.
      }

      // 1. Sync each single-item line idempotently to Stock Oversee (record_camera_movement)
      let allItemsSynced = true;
      const nextItems: JobItemLine[] = [];
      const itemMovementIds: Record<string, number | null> = {};
      const itemTransferIds: Record<string, string | null> = {};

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
            journalCode: updated.journalCode || resolvedJournalCode,
            containerNumber: updated.containerNumber || null,
          });
          if (res.movement_id != null) itemMovementIds[it.id] = res.movement_id;
          if (res.transfer_id) itemTransferIds[it.id] = res.transfer_id;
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
      // and mirror metadata + search tokens into drive_media.
      if (updated.driveStatus !== 'uploaded') {
        const folders = buildDriveFolders(updated);
        const assets = buildOrderedJobAssets(updated);
        let driveSkipped = false;
        let driveFailed = false;
        let folderUrl = updated.driveFolderUrl ?? null;

        for (const asset of assets) {
          if (asset.photo.driveUrl) continue;
          const localUri = asset.photo.stampedUri || asset.photo.rawUri;
          const mediaClientId =
            asset.role === 'item' && asset.item
              ? asset.item.clientId
              : derivedMediaUuid(updated.id, asset.role === 'start' ? '0001' : '0002');
          const description = buildDriveSearchDescription({
            photoCode: asset.photoCode,
            journalCode: resolvedJournalCode,
            customerName: updated.customerName,
            containerNumber: updated.containerNumber,
            truckPlate: updated.truckPlate,
            itemName: asset.item ? asset.item.productName : asset.phase === 'begin' ? `Begin ${updated.jobType}` : `Finish ${updated.jobType}`,
            qty: asset.item?.qty ?? null,
            unit: asset.item?.unit ?? null,
            docType: 'OVC',
            docNumber: updated.jobRef,
            note: updated.note,
          });
          const movementId = asset.item ? (itemMovementIds[asset.item.id] ?? null) : null;
          const transferId = asset.item ? (itemTransferIds[asset.item.id] ?? null) : null;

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
              clientId: mediaClientId,
              monthFolder: folders.monthFolder,
              dayFolder: folders.dayFolder,
              jobFolder: folders.jobFolder,
              fileName: asset.fileName,
              imageBase64: base64,
              category: folders.category,
              direction: asset.direction,
              phase: asset.phase,
              journalCode: resolvedJournalCode,
              photoCode: asset.photoCode,
              description,
              locationId: updated.locationId,
              customerName: updated.customerName,
              containerNumber: updated.containerNumber || null,
              truckPlate: updated.truckPlate || null,
              itemName: asset.item ? asset.item.productName : asset.phase,
              qty: asset.item?.qty ?? null,
              unit: asset.item?.unit ?? null,
              overcamJobId: updated.id,
              movementId,
              transferId,
              jobRef: updated.jobRef,
              capturedAt: asset.photo.capturedAt,
              note: updated.note || null,
            });

            if (up.skipped) {
              driveSkipped = true;
              // Record pending drive_media metadata even when Drive OAuth isn't connected yet.
              for (const remainingAsset of assets) {
                if (remainingAsset.photo.driveUrl) continue;
                const remClientId =
                  remainingAsset.role === 'item' && remainingAsset.item
                    ? remainingAsset.item.clientId
                    : derivedMediaUuid(updated.id, remainingAsset.role === 'start' ? '0001' : '0002');
                await upsertDriveMedia({
                  clientId: remClientId,
                  locationId: updated.locationId,
                  journalCode: resolvedJournalCode,
                  photoCode: remainingAsset.photoCode,
                  category: folders.category,
                  direction: remainingAsset.direction,
                  phase: remainingAsset.phase,
                  customerName: updated.customerName,
                  containerNumber: updated.containerNumber || null,
                  truckPlate: updated.truckPlate || null,
                  itemName: remainingAsset.item ? remainingAsset.item.productName : remainingAsset.phase,
                  qty: remainingAsset.item?.qty ?? null,
                  unit: remainingAsset.item?.unit ?? null,
                  overcamJobId: updated.id,
                  movementId: remainingAsset.item ? (itemMovementIds[remainingAsset.item.id] ?? null) : null,
                  transferId: remainingAsset.item ? (itemTransferIds[remainingAsset.item.id] ?? null) : null,
                  jobRef: updated.jobRef,
                  filename: remainingAsset.fileName,
                  capturedAt: remainingAsset.photo.capturedAt,
                  uploadStatus: 'pending',
                  lastError: up.reason || 'drive_not_connected',
                  note: updated.note || null,
                }).catch(() => {});
              }
              break;
            }

            const fUrl = up.drive_folder_url ?? up.folder_url;
            const vUrl = up.drive_web_view_link ?? up.web_view_link;
            const fId = up.drive_file_id ?? up.file_id ?? null;
            if (fUrl) folderUrl = fUrl;
            if (vUrl) {
              if (asset.role === 'start') {
                updated = {
                  ...updated,
                  startPhoto: { ...updated.startPhoto, driveUrl: vUrl, driveFileId: fId },
                };
              } else if (asset.role === 'finish' && updated.finishPhoto) {
                updated = {
                  ...updated,
                  finishPhoto: { ...updated.finishPhoto, driveUrl: vUrl, driveFileId: fId },
                };
              } else if (asset.role === 'item' && asset.item) {
                const targetId = asset.item.id;
                updated = {
                  ...updated,
                  items: updated.items.map((x) =>
                    x.id === targetId
                      ? { ...x, photo: { ...x.photo, driveUrl: vUrl, driveFileId: fId } }
                      : x,
                  ),
                };
              }
            }
          } catch (err) {
            driveFailed = true;
            const msg = err instanceof Error ? err.message : String(err);
            await upsertDriveMedia({
              clientId: mediaClientId,
              locationId: updated.locationId,
              journalCode: resolvedJournalCode,
              photoCode: asset.photoCode,
              category: folders.category,
              direction: asset.direction,
              phase: asset.phase,
              customerName: updated.customerName,
              containerNumber: updated.containerNumber || null,
              truckPlate: updated.truckPlate || null,
              itemName: asset.item ? asset.item.productName : asset.phase,
              qty: asset.item?.qty ?? null,
              unit: asset.item?.unit ?? null,
              overcamJobId: updated.id,
              movementId,
              transferId,
              jobRef: updated.jobRef,
              filename: asset.fileName,
              capturedAt: asset.photo.capturedAt,
              uploadStatus: 'failed',
              lastError: msg,
              note: updated.note || null,
            }).catch(() => {});
          }
        }

        updated = {
          ...updated,
          driveFolderUrl: folderUrl,
          driveStatus: driveSkipped ? 'skipped' : driveFailed ? 'queued' : 'uploaded',
        };
      }

      // 3. Upsert final audit row with final drive_folder_url and canonical journal_code
      if (updated.syncStatus === 'synced') {
        try {
          const finalAudit = await upsertOvercamJob(updated);
          if (finalAudit.journal_code && finalAudit.journal_code !== resolvedJournalCode) {
            updated = applyServerJournalCode(updated, finalAudit.journal_code);
          }
        } catch {
          // Non-fatal: audit row will retry on next sync
        }
      }

      return updated;
    },
    [],
  );

  const syncAllPendingFinished = useCallback(async () => {
    if (Platform.OS === 'web') return;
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

  // Auto-sync queued finished jobs whenever connectivity returns (mobile only)
  useEffect(() => {
    if (Platform.OS !== 'web' && online && session?.user.id) {
      syncAllPendingFinished();
    }
  }, [online, session?.user.id, syncAllPendingFinished]);

  const startJob = useCallback<JobsContextValue['startJob']>(
    async (input) => {
      if (Platform.OS === 'web') {
        throw new Error('OverCam Web is read-only. Capture and submit proof photos on the mobile app.');
      }
      const id = Crypto.randomUUID();
      const now = new Date().toISOString();
      const uid = session?.user.id || 'anon';
      const allocated = await allocateJournalCode({
        userId: uid,
        profile,
        existingJournalCodes: jobsRef.current.map((j) => j.journalCode),
        date: input.startPhoto.capturedAt || now,
      });

      const baseJob: OverCamJob = {
        id,
        jobRef: makeJobRef(input.jobType, id),
        journalCode: allocated.journalCode,
        jobType: input.jobType,
        status: 'pending',
        locationId: input.locationId,
        locationCode: input.locationCode,
        customerName: input.customerName.trim() || 'Walk-in Customer',
        containerNumber: input.containerNumber?.trim() || '',
        truckPlate: input.truckPlate.trim(),
        note: input.note.trim(),
        actorId: profile?.id ?? session?.user.id ?? '',
        actorName: profile?.display_name ?? 'Staff',
        createdAt: now,
        finishedAt: null,
        reminderMinutes: prefs.defaultReminderMinutes,
        startPhoto: {
          ...input.startPhoto,
          photoCode: formatPhotoCode(allocated.journalCode, 1),
        },
        items: [],
        finishPhoto: null,
        syncStatus: 'pending',
        driveStatus: 'pending',
      };
      const normalized = reindexJobPhotoCodes(baseJob);
      const notifId = await scheduleJobReminder(normalized);
      const withNotif = { ...normalized, notificationId: notifId };
      await persist([withNotif, ...jobsRef.current]);
      if (online) {
        upsertOvercamJob(withNotif)
          .then((res) => {
            if (res.journal_code && res.journal_code !== withNotif.journalCode) {
              const updatedList = jobsRef.current.map((j) =>
                j.id === withNotif.id ? applyServerJournalCode(j, res.journal_code!) : j,
              );
              persist(updatedList).catch(() => {});
            }
          })
          .catch(() => {});
      }
      return withNotif;
    },
    [profile, session?.user.id, prefs.defaultReminderMinutes, persist, online],
  );

  const addItemToJob = useCallback<JobsContextValue['addItemToJob']>(
    async (jobId, itemInput) => {
      if (Platform.OS === 'web') {
        throw new Error('OverCam Web is read-only. Attach items using the mobile camera app.');
      }
      const item: JobItemLine = {
        ...itemInput,
        id: Crypto.randomUUID(),
        clientId: Crypto.randomUUID(),
      };
      const next = jobsRef.current.map((j) => (j.id === jobId ? attachItemToPendingJob(j, item) : j));
      await persist(next);
      if (online) {
        const updatedJob = next.find((j) => j.id === jobId);
        if (updatedJob && updatedJob.status === 'pending') {
          upsertOvercamJob(updatedJob).catch(() => {});
        }
      }
    },
    [persist, online],
  );

  const adjustPendingJob = useCallback<JobsContextValue['adjustPendingJob']>(
    async (jobId, patch) => {
      if (Platform.OS === 'web') return;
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
      if (Platform.OS === 'web') return;
      const next = jobsRef.current.map((j) => (j.id === jobId ? updatePendingJobItem(j, itemId, patch) : j));
      await persist(next);
    },
    [persist],
  );

  const deletePendingItem = useCallback<JobsContextValue['deletePendingItem']>(
    async (jobId, itemId) => {
      if (Platform.OS === 'web') return;
      const next = jobsRef.current.map((j) => (j.id === jobId ? removePendingJobItem(j, itemId) : j));
      await persist(next);
    },
    [persist],
  );

  const swapPendingPhoto = useCallback<JobsContextValue['swapPendingPhoto']>(
    async (jobId, target, photo) => {
      if (Platform.OS === 'web') {
        throw new Error('OverCam Web is read-only. Photo retakes must be captured on mobile.');
      }
      const next = jobsRef.current.map((j) => (j.id === jobId ? replacePendingJobPhoto(j, target, photo) : j));
      await persist(next);
    },
    [persist],
  );

  const discardPendingJob = useCallback<JobsContextValue['discardPendingJob']>(
    async (jobId) => {
      if (Platform.OS === 'web') return;
      const target = jobsRef.current.find((j) => j.id === jobId);
      if (!target || target.status === 'finished') return;
      await cancelJobReminder(target.notificationId);
      await persist(jobsRef.current.filter((j) => j.id !== jobId));
    },
    [persist],
  );

  const syncPendingAnnouncement = useCallback<JobsContextValue['syncPendingAnnouncement']>(
    async (jobId) => {
      if (Platform.OS === 'web') return;
      const target = jobsRef.current.find((j) => j.id === jobId);
      if (!target || target.status !== 'pending' || !online) return;
      try {
        const res = await upsertOvercamJob(reindexJobPhotoCodes(target));
        if (res.journal_code && res.journal_code !== target.journalCode) {
          await persist(
            jobsRef.current.map((j) => (j.id === jobId ? applyServerJournalCode(j, res.journal_code!) : j)),
          );
        }
      } catch {
        // Non-blocking: pending share still completes locally/WhatsApp
      }
    },
    [online, persist],
  );

  const setStampedPhotosAndFinish = useCallback<JobsContextValue['setStampedPhotosAndFinish']>(
    async (jobId, stampedMap) => {
      if (Platform.OS === 'web') {
        throw new Error('OverCam Web is read-only. Finish & stock sync must run on the mobile app.');
      }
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
        syncPendingAnnouncement,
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

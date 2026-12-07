// Pure, platform-independent business logic for OverCam jobs:
//   - Strict immutability after Finish (finished jobs can never be mutated)
//   - Ordered photo filenames (01_BEGIN -> 02_ITEM1 -> ... -> N_FINISH) & Google Drive folder paths
//   - Tri-lingual (EN / ID / MS) WhatsApp & Telegram timeline captions + Daily Report summary
//   - Safe batch chunking (> 30 photos) for Android ACTION_SEND_MULTIPLE
import { tr } from './i18n';
import type { JobItemLine, JobPhoto, JobType, LangCode, OverCamJob } from './types';

export function assertPendingJob(job: OverCamJob): void {
  if (job.status === 'finished') {
    throw new Error('Finished jobs are permanently locked and cannot be modified.');
  }
}

export function updatePendingJobFields(
  job: OverCamJob,
  patch: Partial<Pick<OverCamJob, 'customerName' | 'truckPlate' | 'note' | 'reminderMinutes'>>,
): OverCamJob {
  assertPendingJob(job);
  const next: OverCamJob = {
    ...job,
    customerName: patch.customerName !== undefined ? patch.customerName : job.customerName,
    truckPlate: patch.truckPlate !== undefined ? patch.truckPlate : job.truckPlate,
    note: patch.note !== undefined ? patch.note : job.note,
    reminderMinutes:
      patch.reminderMinutes !== undefined
        ? Math.max(5, Math.min(480, Math.round(patch.reminderMinutes)))
        : job.reminderMinutes,
  };
  // Invalidate previously rendered stamped copies if customer/plate/note changed so Finish re-renders cleanly.
  const textChanged =
    next.customerName !== job.customerName || next.truckPlate !== job.truckPlate || next.note !== job.note;
  if (textChanged) {
    next.startPhoto = { ...next.startPhoto, stampedUri: null };
    next.items = next.items.map((it) => ({ ...it, photo: { ...it.photo, stampedUri: null } }));
    if (next.finishPhoto) next.finishPhoto = { ...next.finishPhoto, stampedUri: null };
  }
  return next;
}

export function attachItemToPendingJob(job: OverCamJob, item: JobItemLine): OverCamJob {
  assertPendingJob(job);
  return { ...job, items: [...job.items, item] };
}

export function updatePendingJobItem(
  job: OverCamJob,
  itemId: string,
  patch: Partial<
    Pick<
      JobItemLine,
      'productId' | 'productName' | 'productCode' | 'unit' | 'structured' | 'gradeId' | 'gradeName' | 'qty' | 'action'
    >
  >,
): OverCamJob {
  assertPendingJob(job);
  return {
    ...job,
    items: job.items.map((it) => {
      if (it.id !== itemId) return it;
      return {
        ...it,
        ...patch,
        qty: patch.qty !== undefined ? Math.max(0.001, Number(patch.qty) || 1) : it.qty,
        photo: { ...it.photo, stampedUri: null },
      };
    }),
  };
}

export function removePendingJobItem(job: OverCamJob, itemId: string): OverCamJob {
  assertPendingJob(job);
  return { ...job, items: job.items.filter((it) => it.id !== itemId) };
}

export function replacePendingJobPhoto(
  job: OverCamJob,
  target: { kind: 'start' } | { kind: 'finish' } | { kind: 'item'; itemId: string },
  photo: JobPhoto,
): OverCamJob {
  assertPendingJob(job);
  if (target.kind === 'start') return { ...job, startPhoto: photo };
  if (target.kind === 'finish') return { ...job, finishPhoto: photo };
  return {
    ...job,
    items: job.items.map((it) => (it.id === target.itemId ? { ...it, photo } : it)),
  };
}

export function lockFinishedJob(job: OverCamJob, finishedAtIso: string): OverCamJob {
  assertPendingJob(job);
  if (!job.finishPhoto) {
    throw new Error('A Finish photo is required before finishing and locking a job.');
  }
  return {
    ...job,
    status: 'finished',
    finishedAt: finishedAtIso,
    syncStatus: 'queued',
    driveStatus: 'queued',
    notificationId: null,
  };
}

// ---------- Formatting & Ordered File Naming ----------

export function formatClock(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatStampDate(iso: string): string {
  const d = new Date(iso);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

export function safeSlug(input: string, maxLen = 40): string {
  return (
    input
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, maxLen) || 'OverCam'
  );
}

export function buildDriveFolders(job: OverCamJob): {
  monthFolder: string;
  dayFolder: string;
  jobFolder: string;
} {
  const d = new Date(job.startPhoto.capturedAt);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hhmm = formatClock(job.startPhoto.capturedAt).replace(':', '-');
  return {
    monthFolder: `${yyyy}-${mm}`,
    dayFolder: `${yyyy}-${mm}-${dd}`,
    jobFolder: `${hhmm}_${job.jobType}_${safeSlug(job.customerName, 32)}_${safeSlug(job.jobRef, 16)}`,
  };
}

export type OrderedJobAsset = {
  index: number;
  role: 'start' | 'item' | 'finish';
  fileName: string;
  photo: JobPhoto;
  item?: JobItemLine;
};

/** Returns all photos of a job in strict 1. Start -> 2. Items -> 3. Finish chronological order. */
export function buildOrderedJobAssets(job: OverCamJob): OrderedJobAsset[] {
  const assets: OrderedJobAsset[] = [];
  let idx = 1;
  const pad = (n: number) => String(n).padStart(2, '0');

  assets.push({
    index: idx,
    role: 'start',
    fileName: `${pad(idx)}_BEGIN-${job.jobType}_${formatClock(job.startPhoto.capturedAt).replace(':', '-')}.jpg`,
    photo: job.startPhoto,
  });
  idx++;

  for (let i = 0; i < job.items.length; i++) {
    const it = job.items[i];
    assets.push({
      index: idx,
      role: 'item',
      fileName: `${pad(idx)}_ITEM${i + 1}_${it.action}_${safeSlug(it.productCode || it.productName, 18)}_${formatQty(it.qty)}${safeSlug(it.unit, 8)}_${formatClock(it.photo.capturedAt).replace(':', '-')}.jpg`,
      photo: it.photo,
      item: it,
    });
    idx++;
  }

  if (job.finishPhoto) {
    assets.push({
      index: idx,
      role: 'finish',
      fileName: `${pad(idx)}_FINISH-${job.jobType}_${formatClock(job.finishPhoto.capturedAt).replace(':', '-')}.jpg`,
      photo: job.finishPhoto,
    });
  }

  return assets;
}

/** Splits large photo arrays (e.g. >30 photos on giant truckloads) into safe WhatsApp share batches. */
export function chunkPhotoBatch<T>(items: T[], maxPerBatch = 30): T[][] {
  if (maxPerBatch < 1) throw new Error('maxPerBatch must be >= 1');
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += maxPerBatch) {
    out.push(items.slice(i, i + maxPerBatch));
  }
  return out;
}

/** Formats the searchable WhatsApp / Telegram timeline message in the team's chosen Stamp Language. */
export function buildJobTimelineCaption(job: OverCamJob, stampLang: LangCode, onlineSynced: boolean): string {
  const L = tr(stampLang);
  const isMuat = job.jobType === 'MUAT';
  const startLbl = isMuat ? L.beginMuat : L.beginBongkar;
  const finishLbl = isMuat ? L.finishMuat : L.finishBongkar;
  const startClock = formatClock(job.startPhoto.capturedAt);
  const finishClock = job.finishPhoto ? formatClock(job.finishPhoto.capturedAt) : '--:--';
  const plateSuffix = job.truckPlate.trim() ? ` (${job.truckPlate.trim()})` : '';

  const lines: string[] = [
    `${isMuat ? '🚛' : '📥'} *${finishLbl.toUpperCase()} — ${job.locationCode}*`,
    `${L.stampCustomer}: ${job.customerName}${plateSuffix}`,
    `1. ${startLbl} — ${startClock} (${job.customerName})`,
  ];

  if (job.items.length > 0) {
    lines.push(`2. ${isMuat ? L.waItemsLoaded : L.waItemsUnloaded}:`);
    job.items.forEach((it, idx) => {
      const route = it.action === 'TRANSFER' && it.toLocationCode ? ` [${it.fromLocationCode}→${it.toLocationCode}]` : '';
      lines.push(
        `   • #${idx + 1} ${it.productName} (${L.stampGrade} ${it.gradeName}) — ${formatQty(it.qty)} ${it.unit}${route} [${formatClock(it.photo.capturedAt)}]`,
      );
    });
  }

  if (job.finishPhoto) {
    lines.push(`3. ${finishLbl} — ${finishClock} (${job.customerName})`);
    const mins = Math.max(
      0,
      Math.round((new Date(job.finishPhoto.capturedAt).getTime() - new Date(job.startPhoto.capturedAt).getTime()) / 60000),
    );
    lines.push(`${L.stampDuration}: ${mins} min · ${L.stampBy}: ${job.actorName}`);
  } else {
    lines.push(`${L.stampBy}: ${job.actorName}`);
  }

  if (job.note.trim()) lines.push(`${L.stampNote}: ${job.note.trim()}`);
  lines.push(`Ref: ${job.jobRef} · ${onlineSynced ? `✅ ${L.waSynced}` : `⏳ ${L.waQueued}`}`);
  return lines.join('\n');
}

/** Formats the Daily Report summary of all Finished Trucks Today. */
export function buildDailyReportCaption(jobs: OverCamJob[], stampLang: LangCode, dateLabel: string): string {
  const L = tr(stampLang);
  const done = jobs.filter((j) => j.status === 'finished');
  const muat = done.filter((j) => j.jobType === 'MUAT');
  const bongkar = done.filter((j) => j.jobType === 'BONGKAR');
  const lines: string[] = [
    `📋 *${L.waDailyTitle} — ${dateLabel}*`,
    `${L.dailyMuat}: ${muat.length} | ${L.dailyBongkar}: ${bongkar.length} | ${L.dailyDone}: ${done.length}`,
    '',
  ];
  done.forEach((j, idx) => {
    const startClock = formatClock(j.startPhoto.capturedAt);
    const endClock = j.finishPhoto ? formatClock(j.finishPhoto.capturedAt) : '--:--';
    const plate = j.truckPlate.trim() ? ` (${j.truckPlate.trim()})` : '';
    lines.push(`${idx + 1}. [${j.jobType}] ${j.customerName}${plate} · ${startClock}–${endClock} · ${j.items.length} item(s) · ${j.jobRef}`);
  });
  return lines.join('\n');
}

export function isSameLocalDay(isoA: string, isoB: string): boolean {
  const a = new Date(isoA);
  const b = new Date(isoB);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function makeJobRef(jobType: JobType, id: string): string {
  const prefix = jobType === 'MUAT' ? 'MT' : 'BK';
  return `#${prefix}-${id.replace(/-/g, '').slice(0, 4).toUpperCase()}`;
}

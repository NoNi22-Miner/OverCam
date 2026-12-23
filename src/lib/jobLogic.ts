// Pure, platform-independent business logic for OverCam jobs:
//   - Strict immutability after Finish (finished jobs can never be mutated)
//   - Staff-ID journal codes (`DJ<YYMMDD><StaffID>[W<2>]<Seq>`) & sequential photo codes (`...P01`)
//   - Ordered photo filenames (`01-<PhotoCode>-...jpg`) & Google Drive category folders (`Input` / `Output`)
//   - Tri-lingual (EN / ID / MS) WhatsApp & Telegram Pending + Finish captions & Daily Report summary
//   - Safe batch chunking (> 30 photos) for Android ACTION_SEND_MULTIPLE
import { tr } from './i18n';
import {
  formatDrivePhotoFilename,
  formatPhotoCode,
  formatRevisedName,
  formatRevisionCode,
  sanitizeAlnumUpper,
  type JournalDirection,
} from './journalCode';
import type { JobItemLine, JobPhoto, JobType, LangCode, OverCamJob, ReviseOvercamResult } from './types';

export function assertPendingJob(job: OverCamJob): void {
  if (job.status === 'finished') {
    throw new Error('Finished jobs are permanently locked and cannot be modified.');
  }
}

export function effectiveJobJournalCode(job: Pick<OverCamJob, 'journalCode' | 'jobRef'>): string {
  return sanitizeAlnumUpper(job.journalCode, 40) || sanitizeAlnumUpper(job.jobRef, 20) || 'DJ';
}

/** Ensures `startPhoto`, `items[i].photo`, and `finishPhoto` carry sequential `<journalCode>P01..PNN` tokens. */
export function reindexJobPhotoCodes(job: OverCamJob, overrideJournalCode?: string | null): OverCamJob {
  const code = sanitizeAlnumUpper(overrideJournalCode ?? effectiveJobJournalCode(job), 40) || 'DJ';
  let idx = 1;
  const startPhoto: JobPhoto = {
    ...job.startPhoto,
    photoCode: formatPhotoCode(code, idx++),
  };
  const items: JobItemLine[] = job.items.map((it) => ({
    ...it,
    photo: {
      ...it.photo,
      photoCode: formatPhotoCode(code, idx++),
    },
  }));
  const finishPhoto: JobPhoto | null = job.finishPhoto
    ? {
        ...job.finishPhoto,
        photoCode: formatPhotoCode(code, idx),
      }
    : null;
  return {
    ...job,
    journalCode: overrideJournalCode ? code : job.journalCode || code,
    startPhoto,
    items,
    finishPhoto,
  };
}

/** Updates only server-resolved collision retry journal_code (e.g. R2) without mutating locked timestamps/items. */
export function applyServerJournalCode(job: OverCamJob, serverJournalCode: string): OverCamJob {
  return reindexJobPhotoCodes(job, serverJournalCode);
}

export function updatePendingJobFields(
  job: OverCamJob,
  patch: Partial<Pick<OverCamJob, 'customerName' | 'containerNumber' | 'truckPlate' | 'note' | 'reminderMinutes'>>,
): OverCamJob {
  assertPendingJob(job);
  const next: OverCamJob = {
    ...job,
    customerName: patch.customerName !== undefined ? patch.customerName : job.customerName,
    containerNumber: patch.containerNumber !== undefined ? patch.containerNumber : job.containerNumber,
    truckPlate: patch.truckPlate !== undefined ? patch.truckPlate : job.truckPlate,
    note: patch.note !== undefined ? patch.note : job.note,
    reminderMinutes:
      patch.reminderMinutes !== undefined
        ? Math.max(5, Math.min(480, Math.round(patch.reminderMinutes)))
        : job.reminderMinutes,
  };
  // Invalidate previously rendered stamped copies if customer/container/plate/note changed so Finish re-renders cleanly.
  const textChanged =
    next.customerName !== job.customerName ||
    (next.containerNumber ?? '') !== (job.containerNumber ?? '') ||
    next.truckPlate !== job.truckPlate ||
    next.note !== job.note;
  if (textChanged) {
    next.startPhoto = { ...next.startPhoto, stampedUri: null };
    next.items = next.items.map((it) => ({ ...it, photo: { ...it.photo, stampedUri: null } }));
    if (next.finishPhoto) next.finishPhoto = { ...next.finishPhoto, stampedUri: null };
  }
  return reindexJobPhotoCodes(next);
}

export function attachItemToPendingJob(job: OverCamJob, item: JobItemLine): OverCamJob {
  assertPendingJob(job);
  return reindexJobPhotoCodes({ ...job, items: [...job.items, item] });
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
  return reindexJobPhotoCodes({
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
  });
}

export function removePendingJobItem(job: OverCamJob, itemId: string): OverCamJob {
  assertPendingJob(job);
  return reindexJobPhotoCodes({ ...job, items: job.items.filter((it) => it.id !== itemId) });
}

export function replacePendingJobPhoto(
  job: OverCamJob,
  target: { kind: 'start' } | { kind: 'finish' } | { kind: 'item'; itemId: string },
  photo: JobPhoto,
): OverCamJob {
  assertPendingJob(job);
  if (target.kind === 'start') return reindexJobPhotoCodes({ ...job, startPhoto: photo });
  if (target.kind === 'finish') return reindexJobPhotoCodes({ ...job, finishPhoto: photo });
  return reindexJobPhotoCodes({
    ...job,
    items: job.items.map((it) => (it.id === target.itemId ? { ...it, photo } : it)),
  });
}

export function lockFinishedJob(job: OverCamJob, finishedAtIso: string): OverCamJob {
  assertPendingJob(job);
  if (!job.finishPhoto) {
    throw new Error('A Finish photo is required before finishing and locking a job.');
  }
  return reindexJobPhotoCodes({
    ...job,
    status: 'finished',
    finishedAt: finishedAtIso,
    syncStatus: 'queued',
    driveStatus: 'queued',
    notificationId: null,
  });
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

export function formatCustomerContainerLabel(job: Pick<OverCamJob, 'customerName' | 'containerNumber'>): string {
  const cust = (job.customerName || 'Customer').trim();
  const ctr = (job.containerNumber ?? '').trim();
  return ctr ? `${cust} [${ctr}]` : cust;
}

export function buildDriveFolders(job: OverCamJob): {
  monthFolder: string;
  dayFolder: string;
  category: 'overcam_muat' | 'overcam_bongkar';
  jobFolder: string;
} {
  const d = new Date(job.startPhoto.capturedAt);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hhmm = formatClock(job.startPhoto.capturedAt).replace(':', '-');
  const code = effectiveJobJournalCode(job);
  const custCtr = job.containerNumber?.trim()
    ? `${job.customerName} ${job.containerNumber.trim()}`
    : job.customerName;
  return {
    monthFolder: `${yyyy}-${mm}`,
    dayFolder: `${yyyy}-${mm}-${dd}`,
    category: job.jobType === 'BONGKAR' ? 'overcam_bongkar' : 'overcam_muat',
    jobFolder: `${hhmm}_${safeSlug(code, 32)}_${safeSlug(custCtr, 32)}`,
  };
}

export type OrderedJobAsset = {
  index: number;
  role: 'start' | 'item' | 'finish';
  phase: 'begin' | 'item' | 'finish';
  direction: JournalDirection;
  photoCode: string;
  fileName: string;
  photo: JobPhoto;
  item?: JobItemLine;
};

/** Returns all photos of a job in strict 1. Start -> 2. Items -> 3. Finish chronological order. */
export function buildOrderedJobAssets(job: OverCamJob): OrderedJobAsset[] {
  const normalized = reindexJobPhotoCodes(job);
  const assets: OrderedJobAsset[] = [];
  let idx = 1;
  const custOrCtr = normalized.containerNumber?.trim()
    ? `${normalized.customerName} ${normalized.containerNumber.trim()}`
    : normalized.customerName;
  const jobDir: JournalDirection = normalized.jobType === 'BONGKAR' ? 'IN' : 'OUT';

  const startCode = normalized.startPhoto.photoCode || formatPhotoCode(effectiveJobJournalCode(normalized), idx);
  assets.push({
    index: idx,
    role: 'start',
    phase: 'begin',
    direction: jobDir,
    photoCode: startCode,
    fileName: formatDrivePhotoFilename({
      index: idx,
      photoCode: startCode,
      direction: jobDir,
      customerOrContainer: custOrCtr,
      itemOrPhase: `Begin${normalized.jobType}`,
    }),
    photo: normalized.startPhoto,
  });
  idx++;

  for (let i = 0; i < normalized.items.length; i++) {
    const it = normalized.items[i];
    const itemCode = it.revCode || it.photo.photoCode || formatPhotoCode(effectiveJobJournalCode(normalized), idx);
    assets.push({
      index: idx,
      role: 'item',
      phase: 'item',
      direction: it.action,
      photoCode: itemCode,
      fileName: formatDrivePhotoFilename({
        index: idx,
        photoCode: itemCode,
        direction: it.action,
        customerOrContainer: custOrCtr,
        itemOrPhase: it.productCode || it.productName,
        qty: it.qty,
        unit: it.unit,
        revNo: it.revCount,
      }),
      photo: it.photo,
      item: it,
    });
    idx++;
  }

  if (normalized.finishPhoto) {
    const finishCode =
      normalized.finishPhoto.photoCode || formatPhotoCode(effectiveJobJournalCode(normalized), idx);
    assets.push({
      index: idx,
      role: 'finish',
      phase: 'finish',
      direction: jobDir,
      photoCode: finishCode,
      fileName: formatDrivePhotoFilename({
        index: idx,
        photoCode: finishCode,
        direction: jobDir,
        customerOrContainer: custOrCtr,
        itemOrPhase: `Finish${normalized.jobType}`,
      }),
      photo: normalized.finishPhoto,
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

/** Formats non-locking Pending / Unfinished announcement text for WhatsApp/Telegram. */
export function buildPendingAnnouncementCaption(job: OverCamJob, stampLang: LangCode): string {
  const L = tr(stampLang);
  const normalized = reindexJobPhotoCodes(job);
  const code = effectiveJobJournalCode(normalized);
  const startClock = formatClock(normalized.startPhoto.capturedAt);
  const custLine = formatCustomerContainerLabel(normalized);
  const plateSuffix = normalized.truckPlate.trim() ? ` (${normalized.truckPlate.trim()})` : '';
  const modeLabel = normalized.jobType === 'MUAT' ? L.beginMuat : L.beginBongkar;

  const lines: string[] = [
    `⏳ *${L.waPendingTitle} — ${normalized.locationCode}*`,
    `${L.waJournalCode}: ${code} · ${modeLabel}`,
    `${L.stampCustomer}: ${custLine}${plateSuffix}`,
    `${L.waTimeStart}: ${startClock} (${normalized.startPhoto.photoCode})`,
  ];

  if (normalized.items.length > 0) {
    normalized.items.forEach((it, idx) => {
      const itemCode = it.photo.photoCode || formatPhotoCode(code, idx + 2);
      const gradeSuffix = it.structured && it.gradeName ? ` (${L.stampGrade} ${it.gradeName})` : '';
      lines.push(
        `${idx + 1}. ${normalized.customerName} = ${it.productName}${gradeSuffix} = ${formatQty(it.qty)} ${it.unit} (${itemCode})`,
      );
    });
  } else {
    lines.push(L.waNoItemsYet);
  }

  if (normalized.note.trim()) lines.push(`${L.stampNote}: ${normalized.note.trim()}`);
  lines.push(`${L.stampBy}: ${normalized.actorName} · Ref: ${normalized.jobRef}`);
  return lines.join('\n');
}

/** Formats the searchable WhatsApp / Telegram timeline message in the team's chosen Stamp Language. */
export function buildJobTimelineCaption(job: OverCamJob, stampLang: LangCode, onlineSynced: boolean): string {
  const L = tr(stampLang);
  const normalized = reindexJobPhotoCodes(job);
  const code = effectiveJobJournalCode(normalized);
  const isMuat = normalized.jobType === 'MUAT';
  const startLbl = isMuat ? L.beginMuat : L.beginBongkar;
  const finishLbl = isMuat ? L.finishMuat : L.finishBongkar;
  const startClock = formatClock(normalized.startPhoto.capturedAt);
  const finishClock = normalized.finishPhoto ? formatClock(normalized.finishPhoto.capturedAt) : '--:--';
  const custLine = formatCustomerContainerLabel(normalized);
  const plateSuffix = normalized.truckPlate.trim() ? ` (${normalized.truckPlate.trim()})` : '';
  const beginCode = normalized.startPhoto.photoCode || formatPhotoCode(code, 1);

  const lines: string[] = [
    `${isMuat ? '🚛' : '📥'} *${finishLbl.toUpperCase()} — ${normalized.locationCode}*`,
    `${L.stampCustomer}: ${custLine}${plateSuffix}`,
    `${startLbl}: ${startClock} (${beginCode})`,
  ];

  if (normalized.items.length > 0) {
    lines.push(`${isMuat ? L.waItemsLoaded : L.waItemsUnloaded}:`);
    normalized.items.forEach((it, idx) => {
      const itemCode = it.revCode || it.photo.photoCode || formatPhotoCode(code, idx + 2);
      const route = it.action === 'TRANSFER' && it.toLocationCode ? ` [${it.fromLocationCode}→${it.toLocationCode}]` : '';
      const gradeSuffix = it.structured && it.gradeName ? ` (${L.stampGrade} ${it.gradeName})` : '';
      const displayName =
        it.revCount && it.revCount > 0 && !/\[REV\d+\]$/i.test(it.productName)
          ? formatRevisedName(it.productName, it.revCount)
          : it.productName;
      lines.push(
        `${idx + 1}. ${normalized.customerName} = ${displayName}${gradeSuffix} = ${formatQty(it.qty)} ${it.unit}${route} (${itemCode})`,
      );
    });
  }

  if (normalized.finishPhoto) {
    const finishCode =
      normalized.finishPhoto.photoCode || formatPhotoCode(code, normalized.items.length + 2);
    lines.push(`${finishLbl}: ${finishClock} (${finishCode})`);
    const mins = Math.max(
      0,
      Math.round(
        (new Date(normalized.finishPhoto.capturedAt).getTime() -
          new Date(normalized.startPhoto.capturedAt).getTime()) /
          60000,
      ),
    );
    lines.push(`${L.stampDuration}: ${mins} min · ${L.stampBy}: ${normalized.actorName}`);
  } else {
    lines.push(`${L.stampBy}: ${normalized.actorName}`);
  }

  if (normalized.note.trim()) lines.push(`${L.stampNote}: ${normalized.note.trim()}`);
  if (normalized.revCount && normalized.revCount > 0) {
    const revTag = normalized.lastRevCode || formatRevisionCode(code, normalized.revCount);
    lines.push(`📝 [REV${normalized.revCount}] ${revTag}${normalized.lastRevReason ? ` · ${normalized.lastRevReason}` : ''}`);
  }
  lines.push(
    `${L.waJournalCode}: ${code} · Ref: ${normalized.jobRef} · ${onlineSynced ? `✅ ${L.waSynced}` : `⏳ ${L.waQueued}`}`,
  );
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
    const ctr = j.containerNumber?.trim() ? ` [${j.containerNumber.trim()}]` : '';
    const plate = j.truckPlate.trim() ? ` (${j.truckPlate.trim()})` : '';
    const code = effectiveJobJournalCode(j);
    const revBadge = j.revCount && j.revCount > 0 ? ` [REV${j.revCount}${j.lastRevCode ? `:${j.lastRevCode}` : ''}]` : '';
    lines.push(
      `${idx + 1}. [${j.jobType}] ${j.customerName}${ctr}${plate}${revBadge} · ${startClock}–${endClock} · ${j.items.length} item(s) · ${code}`,
    );
  });
  return lines.join('\n');
}

/** Applies a confirmed server notarized revision onto the cached finished OverCam job without unlocking it. */
export function applyLocalJobRevision(
  job: OverCamJob,
  res: ReviseOvercamResult,
  patch: {
    itemId?: string | null;
    reason: string;
    newProductId?: string | null;
    newProductCode?: string | null;
    newGradeId?: string | null;
    newGradeName?: string | null;
    newNote?: string | null;
  },
): OverCamJob {
  const nextItems = job.items.map((it) => {
    if (!patch.itemId || (it.id !== patch.itemId && it.clientId !== patch.itemId)) return it;
    const revNo = res.item_rev_count > 0 ? res.item_rev_count : (it.revCount ?? 0) + 1;
    const origPhotoCode = it.origPhotoCode ?? it.photo.photoCode ?? res.orig_photo_code ?? null;
    const origProductName = it.origProductName ?? it.productName;
    const origQty = it.origQty ?? it.qty;
    const revCode = res.rev_code || formatRevisionCode(origPhotoCode || effectiveJobJournalCode(job), revNo);
    const revisedName = res.revised_item_name || formatRevisedName(it.productName, revNo);
    const nextHistory = [
      ...(it.revisions ?? []),
      {
        rev_no: revNo,
        rev_code: revCode,
        rev_name: revisedName,
        reason: patch.reason.trim(),
        actor_name: res.actor_name,
        is_web: res.is_web,
        created_at: res.created_at,
      },
    ];
    return {
      ...it,
      productId: patch.newProductId ?? it.productId,
      productName: revisedName,
      productCode: patch.newProductCode ?? it.productCode,
      unit: res.unit ?? it.unit,
      gradeId: patch.newGradeId !== undefined ? patch.newGradeId : it.gradeId,
      gradeName: patch.newGradeName ?? it.gradeName,
      qty: res.qty != null ? res.qty : it.qty,
      revCount: revNo,
      revCode,
      origProductName,
      origQty,
      origPhotoCode,
      revisions: nextHistory,
    };
  });

  return {
    ...job,
    customerName: res.customer_name || job.customerName,
    containerNumber: res.container_number !== undefined ? (res.container_number ?? undefined) : job.containerNumber,
    truckPlate: res.truck_plate !== undefined ? (res.truck_plate ?? '') : job.truckPlate,
    note: patch.newNote !== undefined ? (patch.newNote ?? '') : job.note,
    items: nextItems,
    revCount: res.job_rev_count > 0 ? res.job_rev_count : (job.revCount ?? 0) + 1,
    lastRevCode: res.rev_code,
    lastRevReason: patch.reason.trim(),
    lastRevAt: res.created_at,
    lastRevBy: res.actor_name,
    driveFolderUrl: res.drive_folder_url ?? job.driveFolderUrl,
  };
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

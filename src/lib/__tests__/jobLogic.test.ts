import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyServerJournalCode,
  attachItemToPendingJob,
  buildDailyReportCaption,
  buildDriveFolders,
  buildJobTimelineCaption,
  buildOrderedJobAssets,
  buildPendingAnnouncementCaption,
  chunkPhotoBatch,
  lockFinishedJob,
  reindexJobPhotoCodes,
  removePendingJobItem,
  replacePendingJobPhoto,
  updatePendingJobFields,
  updatePendingJobItem,
} from '../jobLogic';
import {
  buildDriveSearchDescription,
  deriveStaffTag,
  formatJournalCode,
  formatPhotoCode,
  parseJournalSeq,
  withCollisionRetrySuffix,
} from '../journalCode';
import type { JobItemLine, OverCamJob } from '../types';

function samplePendingJob(journalCode = 'DJ261219STF0201'): OverCamJob {
  return reindexJobPhotoCodes({
    id: '11111111-2222-3333-4444-555555555555',
    jobRef: '#MT-1111',
    journalCode,
    jobType: 'MUAT',
    status: 'pending',
    locationId: 'loc-wrh',
    locationCode: 'WRH',
    customerName: 'PT Maju Jayaa',
    containerNumber: 'MSKU1234567',
    truckPlate: 'B 9231 XY',
    note: 'SJ-1045',
    actorId: 'user-1',
    actorName: 'Budi',
    createdAt: '2026-12-07T07:14:00.000Z',
    finishedAt: null,
    reminderMinutes: 30,
    startPhoto: {
      rawUri: 'file:///start.jpg',
      stampedUri: 'file:///start-stamped.jpg',
      capturedAt: '2026-12-07T07:14:00.000Z',
    },
    items: [],
    finishPhoto: null,
    syncStatus: 'pending',
    driveStatus: 'pending',
  });
}

function sampleItem(idx = 1): JobItemLine {
  return {
    id: `item-${idx}`,
    clientId: `client-${idx}`,
    action: 'OUT',
    productId: `prod-${idx}`,
    productName: idx === 1 ? 'PLAT BESI SS400 10mm' : 'PIPA BESI SCH40 2"',
    productCode: idx === 1 ? 'IT-0104' : 'IT-0221',
    unit: idx === 1 ? 'pcs' : 'btg',
    structured: idx !== 1,
    gradeId: idx === 1 ? null : 'grade-a',
    gradeName: idx === 1 ? 'Standard' : 'A',
    qty: idx === 1 ? 20 : 5,
    fromLocationId: 'loc-wrh',
    fromLocationCode: 'WRH',
    toLocationId: null,
    toLocationCode: null,
    photo: {
      rawUri: `file:///item-${idx}.jpg`,
      stampedUri: null,
      capturedAt: idx === 1 ? '2026-12-07T07:21:00.000Z' : '2026-12-07T07:26:00.000Z',
    },
  };
}

test('Staff-ID code generator formats mobile, Web W-hash, photo codes, and collision R2 cleanly', () => {
  assert.equal(deriveStaffTag({ userCode: 'STF-02', username: 'budi' }), 'STF02');
  assert.equal(deriveStaffTag({ userCode: null, username: 'andi_gudang' }), 'ANDIGUDA');
  assert.equal(deriveStaffTag({}), 'OWN');

  const d = new Date(2026, 11, 19, 8, 5, 0);
  const mobileCode = formatJournalCode({ date: d, staffTag: 'STF02', isWeb: false, seq: 1 });
  assert.equal(mobileCode, 'DJ261219STF0201');
  assert.equal(formatPhotoCode(mobileCode, 1), 'DJ261219STF0201P01');
  assert.equal(formatPhotoCode(mobileCode, 2), 'DJ261219STF0201P02');

  const webA = formatJournalCode({ date: d, staffTag: 'STF02', isWeb: true, deviceKey: 'oc-web-tab-1', seq: 1 });
  const webB = formatJournalCode({ date: d, staffTag: 'STF02', isWeb: true, deviceKey: 'oc-web-tab-2', seq: 1 });
  assert.match(webA, /^DJ261219STF02W[A-Z0-9]{2}01$/);
  assert.notEqual(webA, mobileCode);
  assert.notEqual(webA, webB);
  assert.equal(parseJournalSeq('DJ261219STF0212R2', 'DJ261219STF02'), 12);
  assert.equal(withCollisionRetrySuffix(mobileCode, 2), 'DJ261219STF0201R2');
});

test('pending job allows fixing customer & container typo and invalidates old stamped URIs', () => {
  const job = samplePendingJob();
  const fixed = updatePendingJobFields(job, {
    customerName: 'PT Maju Jaya',
    containerNumber: 'TEMU9988776',
    reminderMinutes: 45,
  });
  assert.equal(fixed.customerName, 'PT Maju Jaya');
  assert.equal(fixed.containerNumber, 'TEMU9988776');
  assert.equal(fixed.reminderMinutes, 45);
  assert.equal(fixed.startPhoto.stampedUri, null);
});

test('finished job is permanently locked against all mutations', () => {
  let job = samplePendingJob();
  job = attachItemToPendingJob(job, sampleItem(1));
  assert.throws(() => lockFinishedJob(job, '2026-12-07T07:32:00.000Z'), /Finish photo is required/);

  job = replacePendingJobPhoto(job, { kind: 'finish' }, {
    rawUri: 'file:///finish.jpg',
    stampedUri: null,
    capturedAt: '2026-12-07T07:32:00.000Z',
  });
  const locked = lockFinishedJob(job, '2026-12-07T07:32:00.000Z');
  assert.equal(locked.status, 'finished');
  assert.equal(locked.syncStatus, 'queued');

  assert.throws(() => updatePendingJobFields(locked, { containerNumber: 'HACK' }), /permanently locked/);
  assert.throws(() => attachItemToPendingJob(locked, sampleItem(2)), /permanently locked/);
  assert.throws(() => updatePendingJobItem(locked, 'item-1', { qty: 99 }), /permanently locked/);
  assert.throws(() => removePendingJobItem(locked, 'item-1'), /permanently locked/);
  assert.throws(
    () =>
      replacePendingJobPhoto(locked, { kind: 'start' }, {
        rawUri: 'file:///other.jpg',
        stampedUri: null,
        capturedAt: '2026-12-07T07:40:00.000Z',
      }),
    /permanently locked/,
  );

  // Server R2 collision retry remains allowed to backfill journal_code/photo_codes cleanly without unlocking.
  const retried = applyServerJournalCode(locked, 'DJ261219STF0201R2');
  assert.equal(retried.status, 'finished');
  assert.equal(retried.startPhoto.photoCode, 'DJ261219STF0201R2P01');
  assert.equal(retried.items[0].photo.photoCode, 'DJ261219STF0201R2P02');
  assert.equal(retried.finishPhoto?.photoCode, 'DJ261219STF0201R2P03');
});

test('ordered Drive filenames & Output/Input folder routing use single-token photoCode', () => {
  let job = samplePendingJob('DJ261219STF0201');
  job = updatePendingJobFields(job, { customerName: 'Cust ATM', containerNumber: 'MSKU123' });
  job = attachItemToPendingJob(job, sampleItem(1));
  job = attachItemToPendingJob(job, sampleItem(2));
  job = replacePendingJobPhoto(job, { kind: 'finish' }, {
    rawUri: 'file:///finish.jpg',
    stampedUri: null,
    capturedAt: '2026-12-07T07:32:00.000Z',
  });

  const assets = buildOrderedJobAssets(job);
  assert.equal(assets.length, 4);
  assert.equal(assets[0].photoCode, 'DJ261219STF0201P01');
  assert.equal(assets[1].photoCode, 'DJ261219STF0201P02');
  assert.equal(assets[2].photoCode, 'DJ261219STF0201P03');
  assert.equal(assets[3].photoCode, 'DJ261219STF0201P04');
  assert.match(assets[0].fileName, /^01-DJ261219STF0201P01-OUT-CustATMMSKU123-BeginMUAT-0\.jpg$/);
  assert.match(assets[1].fileName, /^02-DJ261219STF0201P02-OUT-CustATMMSKU123-IT0104-20Pcs\.jpg$/);
  assert.match(assets[3].fileName, /^04-DJ261219STF0201P04-OUT-CustATMMSKU123-FinishMUAT-0\.jpg$/);

  const folders = buildDriveFolders(job);
  assert.match(folders.monthFolder, /^\d{4}-\d{2}$/);
  assert.match(folders.dayFolder, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(folders.category, 'overcam_muat');
  assert.match(folders.jobFolder, /_DJ261219STF0201_Cust-ATM-MSKU123$/);

  const desc = buildDriveSearchDescription({
    photoCode: assets[1].photoCode,
    journalCode: 'DJ261219STF0201',
    customerName: 'Cust ATM',
    containerNumber: 'MSKU123',
    itemName: 'Plat besi 8mm',
    qty: 5,
    unit: 'Lembar',
  });
  assert.match(desc, /PhotoCode: DJ261219STF0201P02/);
  assert.match(desc, /Container: MSKU123/);
});

test('Pending announcement & tri-lingual Finish timeline include exact searchable photo codes', () => {
  let job = samplePendingJob('DJ261219STF0201');
  job = updatePendingJobFields(job, { customerName: 'Cust ATM', containerNumber: 'MSKU123' });
  job = attachItemToPendingJob(job, {
    ...sampleItem(1),
    productName: 'Plat besi 8mm x 4ft x 8ft mb',
    qty: 5,
    unit: 'Lembar',
    structured: false,
  });

  const pendingCaption = buildPendingAnnouncementCaption(job, 'en');
  assert.match(pendingCaption, /PENDING \/ NOT FINISHED/);
  assert.match(pendingCaption, /DJ261219STF0201/);
  assert.match(pendingCaption, /Cust ATM \[MSKU123\]/);
  assert.match(pendingCaption, /1\. Cust ATM = Plat besi 8mm x 4ft x 8ft mb = 5 Lembar \(DJ261219STF0201P02\)/);
  assert.equal(job.status, 'pending');

  job = replacePendingJobPhoto(job, { kind: 'finish' }, {
    rawUri: 'file:///finish.jpg',
    stampedUri: null,
    capturedAt: '2026-12-07T07:32:00.000Z',
  });
  const locked = lockFinishedJob(job, '2026-12-07T07:32:00.000Z');

  const en = buildJobTimelineCaption(locked, 'en', true);
  assert.match(en, /FINISH LOADING/);
  assert.match(en, /1\. Cust ATM = Plat besi 8mm x 4ft x 8ft mb = 5 Lembar \(DJ261219STF0201P02\)/);
  assert.match(en, /\(DJ261219STF0201P01\)/);
  assert.match(en, /\(DJ261219STF0201P03\)/);

  const id = buildJobTimelineCaption(locked, 'id', true);
  assert.match(id, /SELESAI MUAT/);
  assert.match(id, /Mulai Muat/);

  const ms = buildJobTimelineCaption(locked, 'ms', false);
  assert.match(ms, /SELESAI MUAT/);
  assert.match(ms, /Pelanggan: Cust ATM \[MSKU123\]/);
  assert.match(ms, /Offline/);

  const daily = buildDailyReportCaption([locked], 'id', '07 Dec 2026');
  assert.match(daily, /LAPORAN HARIAN/);
  assert.match(daily, /Cust ATM \[MSKU123\]/);
  assert.match(daily, /DJ261219STF0201/);
});

test('chunkPhotoBatch safely splits large loads exceeding 30 photos', () => {
  const uris = Array.from({ length: 65 }, (_, i) => `file:///photo-${i + 1}.jpg`);
  const chunks = chunkPhotoBatch(uris, 30);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 30);
  assert.equal(chunks[1].length, 30);
  assert.equal(chunks[2].length, 5);
});

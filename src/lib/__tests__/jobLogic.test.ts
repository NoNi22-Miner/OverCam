import assert from 'node:assert/strict';
import test from 'node:test';
import {
  attachItemToPendingJob,
  buildDailyReportCaption,
  buildDriveFolders,
  buildJobTimelineCaption,
  buildOrderedJobAssets,
  chunkPhotoBatch,
  lockFinishedJob,
  removePendingJobItem,
  replacePendingJobPhoto,
  updatePendingJobFields,
  updatePendingJobItem,
} from '../jobLogic';
import type { JobItemLine, OverCamJob } from '../types';

function samplePendingJob(): OverCamJob {
  return {
    id: '11111111-2222-3333-4444-555555555555',
    jobRef: '#MT-1111',
    jobType: 'MUAT',
    status: 'pending',
    locationId: 'loc-wrh',
    locationCode: 'WRH',
    customerName: 'PT Maju Jayaa',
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
  };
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
    structured: true,
    gradeId: 'grade-a',
    gradeName: 'A',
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

test('pending job allows fixing customer typo and invalidates old stamped URIs', () => {
  const job = samplePendingJob();
  const fixed = updatePendingJobFields(job, { customerName: 'PT Maju Jaya', reminderMinutes: 45 });
  assert.equal(fixed.customerName, 'PT Maju Jaya');
  assert.equal(fixed.reminderMinutes, 45);
  assert.equal(fixed.startPhoto.stampedUri, null);
});

test('finished job is permanently locked against all mutations', () => {
  let job = samplePendingJob();
  job = attachItemToPendingJob(job, sampleItem(1));
  // Requires Finish photo before locking
  assert.throws(() => lockFinishedJob(job, '2026-12-07T07:32:00.000Z'), /Finish photo is required/);

  job = replacePendingJobPhoto(job, { kind: 'finish' }, {
    rawUri: 'file:///finish.jpg',
    stampedUri: null,
    capturedAt: '2026-12-07T07:32:00.000Z',
  });
  const locked = lockFinishedJob(job, '2026-12-07T07:32:00.000Z');
  assert.equal(locked.status, 'finished');
  assert.equal(locked.syncStatus, 'queued');

  assert.throws(() => updatePendingJobFields(locked, { customerName: 'Hacked' }), /permanently locked/);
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
});

test('ordered photo assets maintain strict 01_BEGIN -> 02_ITEM1 -> 03_ITEM2 -> 04_FINISH sorting', () => {
  let job = samplePendingJob();
  job = updatePendingJobFields(job, { customerName: 'PT Maju Jaya' });
  job = attachItemToPendingJob(job, sampleItem(1));
  job = attachItemToPendingJob(job, sampleItem(2));
  job = replacePendingJobPhoto(job, { kind: 'finish' }, {
    rawUri: 'file:///finish.jpg',
    stampedUri: null,
    capturedAt: '2026-12-07T07:32:00.000Z',
  });

  const assets = buildOrderedJobAssets(job);
  assert.equal(assets.length, 4);
  assert.match(assets[0].fileName, /^01_BEGIN-MUAT_/);
  assert.match(assets[1].fileName, /^02_ITEM1_OUT_IT-0104_20pcs_/);
  assert.match(assets[2].fileName, /^03_ITEM2_OUT_IT-0221_5btg_/);
  assert.match(assets[3].fileName, /^04_FINISH-MUAT_/);

  const folders = buildDriveFolders(job);
  assert.match(folders.monthFolder, /^\d{4}-\d{2}$/);
  assert.match(folders.dayFolder, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(folders.jobFolder, /_MUAT_PT-Maju-Jaya_MT-1111$/);
});

test('tri-lingual timeline and daily captions format cleanly in EN, ID, and MS', () => {
  let job = samplePendingJob();
  job = updatePendingJobFields(job, { customerName: 'PT Maju Jaya' });
  job = attachItemToPendingJob(job, sampleItem(1));
  job = replacePendingJobPhoto(job, { kind: 'finish' }, {
    rawUri: 'file:///finish.jpg',
    stampedUri: null,
    capturedAt: '2026-12-07T07:32:00.000Z',
  });
  const locked = lockFinishedJob(job, '2026-12-07T07:32:00.000Z');

  const en = buildJobTimelineCaption(locked, 'en', true);
  assert.match(en, /FINISH LOADING/);
  assert.match(en, /1\. Begin Loading/);
  assert.match(en, /3\. Finish Loading/);

  const id = buildJobTimelineCaption(locked, 'id', true);
  assert.match(id, /SELESAI MUAT/);
  assert.match(id, /1\. Mulai Muat/);

  const ms = buildJobTimelineCaption(locked, 'ms', false);
  assert.match(ms, /SELESAI MUAT/);
  assert.match(ms, /Pelanggan: PT Maju Jaya/);
  assert.match(ms, /Offline/);

  const daily = buildDailyReportCaption([locked], 'id', '07 Dec 2026');
  assert.match(daily, /LAPORAN HARIAN/);
  assert.match(daily, /PT Maju Jaya/);
});

test('chunkPhotoBatch safely splits large loads exceeding 30 photos', () => {
  const uris = Array.from({ length: 65 }, (_, i) => `file:///photo-${i + 1}.jpg`);
  const chunks = chunkPhotoBatch(uris, 30);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 30);
  assert.equal(chunks[1].length, 30);
  assert.equal(chunks[2].length, 5);
});

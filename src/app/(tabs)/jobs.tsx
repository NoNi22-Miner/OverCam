import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/auth';
import { tr } from '../../lib/i18n';
import {
  buildDailyReportCaption,
  effectiveJobJournalCode,
  formatClock,
  formatStampDate,
  isSameLocalDay,
} from '../../lib/jobLogic';
import { useJobs } from '../../lib/jobsStore';
import { sharePendingAnnouncement, shareTextReport } from '../../lib/shareBundle';
import type { OverCamJob } from '../../lib/types';

const TIMER_PRESETS = [15, 30, 45, 60];

export default function PendingAndDailyJobsScreen() {
  const { prefs, stampLang, online } = useAuth();
  const {
    pendingJobs,
    finishedJobs,
    syncing,
    adjustPendingJob,
    syncPendingAnnouncement,
    syncAllPendingFinished,
  } = useJobs();
  const L = tr(prefs.uiLang);
  const router = useRouter();
  const [nowMs, setNowMs] = useState(Date.now());

  // Tick every 30s so elapsed timers and overdue highlights stay live
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const todayIso = new Date(nowMs).toISOString();
  const finishedToday = finishedJobs.filter((j) =>
    isSameLocalDay(j.finishedAt ?? j.createdAt, todayIso),
  );
  const queuedCount = finishedJobs.filter(
    (j) => j.syncStatus !== 'synced' || j.driveStatus === 'queued',
  ).length;
  const muatDone = finishedToday.filter((j) => j.jobType === 'MUAT').length;
  const bongkarDone = finishedToday.filter((j) => j.jobType === 'BONGKAR').length;

  async function onShareDailyReport() {
    const caption = buildDailyReportCaption(finishedToday, stampLang, formatStampDate(todayIso));
    await shareTextReport(caption, `OverCam Daily Report (${formatStampDate(todayIso)})`);
  }

  async function onSharePendingNotice(job: OverCamJob) {
    syncPendingAnnouncement(job.id).catch(() => {});
    await sharePendingAnnouncement({ job, stampLang, socialTarget: prefs.socialTarget });
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{L.tabPending} &amp; Daily Report</Text>
        <View style={[styles.netBadge, { backgroundColor: online ? '#DCFCE7' : '#FEF3C7' }]}>
          <Text style={[styles.netText, { color: online ? '#15803D' : '#B45309' }]}>
            {online ? L.onlineLabel : L.offlineLabel}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {queuedCount > 0 && (
          <View style={styles.queueBanner}>
            <Text style={styles.queueText}>
              ⏳ {queuedCount} {L.queuedBanner}
            </Text>
            <Pressable
              disabled={!online || syncing}
              onPress={syncAllPendingFinished}
              style={[styles.syncBtn, (!online || syncing) && { opacity: 0.5 }]}
            >
              <Text style={styles.syncBtnText}>{syncing ? '...' : L.syncNow}</Text>
            </Pressable>
          </View>
        )}

        {/* SECTION A: Unfinished / Pending Trucks (Adjustable!) */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            ⏱️ {L.pendingSection} ({pendingJobs.length})
          </Text>
        </View>

        {pendingJobs.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>{L.noPendingJobs}</Text>
          </View>
        ) : (
          pendingJobs.map((job) => {
            const elapsedMin = Math.max(
              0,
              Math.floor((nowMs - new Date(job.createdAt).getTime()) / 60000),
            );
            const isOverdue = elapsedMin >= job.reminderMinutes;
            const isMuat = job.jobType === 'MUAT';
            const jCode = effectiveJobJournalCode(job);
            const ctr = job.containerNumber?.trim() ? ` [${job.containerNumber.trim()}]` : '';
            return (
              <View key={job.id} style={[styles.card, isOverdue && styles.cardOverdue]}>
                <View style={styles.rowBetween}>
                  <View style={[styles.badge, { backgroundColor: isMuat ? '#FEF3C7' : '#E0F2FE' }]}>
                    <Text style={[styles.badgeText, { color: isMuat ? '#92400E' : '#0369A1' }]}>
                      {isMuat ? '🚛 MUAT' : '📥 BONGKAR'} · {job.locationCode}
                    </Text>
                  </View>
                  <Text style={[styles.timerText, isOverdue && styles.timerOverdue]}>
                    ⏱️ {elapsedMin}m / {job.reminderMinutes}m
                  </Text>
                </View>

                {isOverdue && <Text style={styles.overdueText}>🔔 {L.overdueAlert}</Text>}

                <Text style={styles.custName}>
                  {job.customerName}
                  {ctr} {job.truckPlate ? `(${job.truckPlate})` : ''}
                </Text>
                <Text style={styles.meta}>
                  {jCode} · Start {formatClock(job.startPhoto.capturedAt)} · {job.items.length} item(s) ·{' '}
                  {job.finishPhoto ? '✓ Finish Pic Ready' : '○ Needs Finish Pic'}
                </Text>

                {/* Adjustable Per-Truck Reminder Timer */}
                <View style={styles.timerRow}>
                  <Text style={styles.meta}>{L.reminderTimer}:</Text>
                  <View style={styles.timerChips}>
                    {TIMER_PRESETS.map((m) => (
                      <Pressable
                        key={m}
                        onPress={() => adjustPendingJob(job.id, { reminderMinutes: m })}
                        style={[styles.chip, job.reminderMinutes === m && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, job.reminderMinutes === m && styles.chipTextActive]}>
                          {m}m
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <View style={styles.actionRow}>
                  <Pressable onPress={() => router.push(`/job/${job.id}`)} style={styles.outlineBtn}>
                    <Text style={styles.outlineBtnText}>✏️ {L.adjustReview}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => onSharePendingNotice(job)}
                    style={[styles.outlineBtn, { borderColor: '#D97706' }]}
                  >
                    <Text style={[styles.outlineBtnText, { color: '#B45309' }]}>
                      ⏳ {L.sharePendingAnnouncement}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      router.push({ pathname: '/(tabs)', params: { step: 'finish', jobId: job.id } })
                    }
                    style={styles.solidBtn}
                  >
                    <Text style={styles.solidBtnText}>🏁 {L.finishPicBtn}</Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}

        {/* SECTION B: Finished Today (Daily Report · Permanently Locked) */}
        <View style={[styles.sectionHeader, { marginTop: 12 }]}>
          <Text style={styles.sectionTitle}>
            🔒 {L.finishedTodaySection} ({finishedToday.length})
          </Text>
          {finishedToday.length > 0 && (
            <Pressable onPress={onShareDailyReport} style={styles.dailyShareBtn}>
              <Text style={styles.dailyShareText}>📤 {L.shareDailyReport}</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.summaryGrid}>
          <View style={styles.summaryTile}>
            <Text style={styles.summaryLabel}>{L.dailyMuat}</Text>
            <Text style={styles.summaryVal}>{muatDone}</Text>
          </View>
          <View style={styles.summaryTile}>
            <Text style={styles.summaryLabel}>{L.dailyBongkar}</Text>
            <Text style={styles.summaryVal}>{bongkarDone}</Text>
          </View>
          <View style={styles.summaryTile}>
            <Text style={styles.summaryLabel}>{L.dailyDone}</Text>
            <Text style={styles.summaryVal}>{finishedToday.length}</Text>
          </View>
        </View>

        {finishedToday.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>{L.noFinishedToday}</Text>
          </View>
        ) : (
          finishedToday.map((job) => {
            const jCode = effectiveJobJournalCode(job);
            const ctr = job.containerNumber?.trim() ? ` [${job.containerNumber.trim()}]` : '';
            return (
              <Pressable key={job.id} onPress={() => router.push(`/job/${job.id}`)} style={styles.doneCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.doneCust} numberOfLines={1}>
                    🔒 {job.customerName}
                    {ctr} {job.truckPlate ? `(${job.truckPlate})` : ''}
                  </Text>
                  <Text style={styles.doneTime}>
                    {formatClock(job.startPhoto.capturedAt)}–
                    {job.finishPhoto ? formatClock(job.finishPhoto.capturedAt) : '--:--'}
                  </Text>
                </View>
                <View style={styles.rowBetween}>
                  <Text style={styles.meta}>
                    {job.jobType} · {job.items.length} item(s) · {jCode}
                  </Text>
                  <Text
                    style={[
                      styles.statusTag,
                      { color: job.syncStatus === 'synced' ? '#15803D' : '#B45309' },
                    ]}
                  >
                    {job.syncStatus === 'synced' ? '✓ Synced' : '⏳ Queued'}
                    {job.driveStatus === 'uploaded' ? ' · ☁️ Drive' : ''}
                  </Text>
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  netBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  netText: { fontSize: 12, fontWeight: '700' },
  content: { padding: 14, gap: 10, paddingBottom: 32 },
  queueBanner: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  queueText: { flex: 1, fontSize: 12, fontWeight: '700', color: '#92400E' },
  syncBtn: { backgroundColor: '#0284C7', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  syncBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A', flex: 1 },
  dailyShareBtn: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  dailyShareText: { fontSize: 12, fontWeight: '800', color: '#0369A1' },
  summaryGrid: { flexDirection: 'row', gap: 8 },
  summaryTile: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  summaryLabel: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  summaryVal: { fontSize: 18, fontWeight: '800', color: '#0F172A', marginTop: 2 },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 13,
    gap: 8,
  },
  cardOverdue: { borderColor: '#EF4444', backgroundColor: '#FEF2F2' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  timerText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  timerOverdue: { color: '#DC2626' },
  overdueText: { fontSize: 12, fontWeight: '800', color: '#DC2626' },
  custName: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  meta: { fontSize: 12, color: '#64748B' },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
    paddingTop: 8,
  },
  timerChips: { flexDirection: 'row', gap: 6 },
  chip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  chipActive: { borderColor: '#0284C7', backgroundColor: '#E0F2FE' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#0369A1' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  outlineBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#0284C7',
    alignItems: 'center',
  },
  outlineBtnText: { fontSize: 13, fontWeight: '800', color: '#0284C7' },
  solidBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#0284C7',
    alignItems: 'center',
  },
  solidBtnText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  doneCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  doneCust: { fontSize: 14, fontWeight: '700', color: '#0F172A', flex: 1 },
  doneTime: { fontSize: 12, fontWeight: '700', color: '#475569' },
  statusTag: { fontSize: 11, fontWeight: '700' },
  emptyCard: {
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    alignItems: 'center',
  },
  emptyText: { fontSize: 13, color: '#64748B', textAlign: 'center' },
});

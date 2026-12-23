import { CameraView } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ItemPickerModal } from '../../components/ItemPickerModal';
import {
  StampBatchRenderer,
  type StampBatchRendererHandle,
} from '../../components/StampBatchRenderer';
import { StampOverlay } from '../../components/StampOverlay';
import { getTeamOvercamJob, stockAtLocation } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { tr } from '../../lib/i18n';
import {
  buildJobTimelineCaption,
  effectiveJobJournalCode,
  formatClock,
  formatQty,
  formatStampDate,
} from '../../lib/jobLogic';
import { pickImageFromStorage } from '../../lib/imageRead';
import { formatPhotoCode } from '../../lib/journalCode';
import { useJobs } from '../../lib/jobsStore';
import {
  savePhotosToGallery,
  shareOrderedJobBundle,
  sharePendingAnnouncement,
  shareTextReport,
} from '../../lib/shareBundle';
import type { Product, StockRow, TeamOvercamJobRow } from '../../lib/types';

type RetakeTarget = { kind: 'start' } | { kind: 'finish' } | { kind: 'item'; itemId: string };

export default function JobDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const isWeb = Platform.OS === 'web';
  const {
    online,
    brand,
    products,
    grades,
    stampLang,
    stampConfig,
    effectivePtName,
    prefs,
  } = useAuth();
  const {
    jobs,
    adjustPendingJob,
    adjustPendingItem,
    deletePendingItem,
    swapPendingPhoto,
    discardPendingJob,
    syncPendingAnnouncement,
    setStampedPhotosAndFinish,
  } = useJobs();

  const L = tr(prefs.uiLang);
  const localJob = jobs.find((j) => j.id === id);

  const [serverJob, setServerJob] = useState<TeamOvercamJobRow | null>(null);
  const [serverLoading, setServerLoading] = useState(false);

  const rendererRef = useRef<StampBatchRendererHandle>(null);
  const retakeCameraRef = useRef<CameraView>(null);

  const [retakeTarget, setRetakeTarget] = useState<RetakeTarget | null>(null);
  const [editItemProductId, setEditItemProductId] = useState<string | null>(null);
  const [stockRows, setStockRows] = useState<StockRow[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if ((!isWeb && localJob) || !id || !online) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setServerLoading(true);
        return getTeamOvercamJob(id);
      })
      .then((res) => {
        if (active) setServerJob(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setServerLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, isWeb, localJob, online]);

  const localJobId = localJob?.id;
  const localJobStatus = localJob?.status;
  const localJobLocId = localJob?.locationId;

  // Load live stock for minus-stock protection preview while job is pending on mobile
  useEffect(() => {
    if (isWeb || !localJobId || localJobStatus !== 'pending' || !localJobLocId || !online) return;
    stockAtLocation(localJobLocId)
      .then(setStockRows)
      .catch(() => {});
  }, [isWeb, localJobId, localJobStatus, localJobLocId, online]);

  if ((isWeb || !localJob) && serverJob) {
    return <ReadOnlyServerJobView job={serverJob} isWeb={isWeb} onBack={() => router.back()} />;
  }

  if (!localJob) {
    return (
      <SafeAreaView style={styles.center}>
        {serverLoading ? (
          <ActivityIndicator size="large" color="#0284C7" />
        ) : (
          <>
            <Text style={styles.meta}>Job not found.</Text>
            <Pressable onPress={() => router.back()} style={styles.outlineBtn}>
              <Text style={styles.outlineBtnText}>Back</Text>
            </Pressable>
          </>
        )}
      </SafeAreaView>
    );
  }

  const job = localJob;
  const locked = isWeb || job.status === 'finished';
  const jCode = effectiveJobJournalCode(job);
  const captionPreview = buildJobTimelineCaption(
    job,
    stampLang,
    locked ? job.syncStatus === 'synced' : online,
  );

  // Calculate minus-stock preview warnings for pending MUAT items
  const shortagePreviews: string[] = [];
  if (!locked && stockRows.length > 0) {
    for (const it of job.items) {
      if (it.action === 'OUT' || it.action === 'TRANSFER') {
        const match = stockRows.find((r) => r.product_id === it.productId);
        const avail = match?.qty ?? 0;
        if (it.qty > avail) {
          shortagePreviews.push(
            `${it.productName} (${it.gradeName}): Req ${formatQty(it.qty)}, Avail ${formatQty(avail)} → clamps to 0 & logs ${formatQty(it.qty - avail)} ${it.unit} in Missing Qty`,
          );
        }
      }
    }
  }

  async function captureRetake() {
    if (!retakeCameraRef.current || !retakeTarget || !job) return;
    try {
      const pic = await retakeCameraRef.current.takePictureAsync({ quality: 0.85 });
      if (!pic?.uri) return;
      const resized = await ImageManipulator.manipulateAsync(
        pic.uri,
        [{ resize: { width: 1400 } }],
        { compress: 0.86, format: ImageManipulator.SaveFormat.JPEG },
      );
      await swapPendingPhoto(job.id, retakeTarget, {
        rawUri: resized.uri,
        stampedUri: null,
        capturedAt: new Date().toISOString(),
      });
      setRetakeTarget(null);
    } catch (err) {
      Alert.alert('Camera Error', err instanceof Error ? err.message : String(err));
    }
  }

  async function onSharePendingNotice() {
    if (!job || locked || busy) return;
    setBusy(true);
    try {
      syncPendingAnnouncement(job.id).catch(() => {});
      await sharePendingAnnouncement({
        job,
        stampLang,
        socialTarget: prefs.socialTarget,
      });
    } finally {
      setBusy(false);
    }
  }

  async function onFinishAndSend() {
    if (!job || locked || busy) return;
    if (!job.finishPhoto) {
      setRetakeTarget({ kind: 'finish' });
      return;
    }
    setBusy(true);
    try {
      const rendered = await rendererRef.current?.renderJobStamps({
        job,
        ptName: effectivePtName,
        logoBase64: brand?.logo,
        stampLang,
        stampConfig,
      });
      const stampedMap = rendered ?? {
        startUri: job.startPhoto.rawUri,
        finishUri: job.finishPhoto.rawUri,
        itemUris: Object.fromEntries(job.items.map((it) => [it.id, it.photo.rawUri])),
        orderedUris: [job.startPhoto.rawUri, ...job.items.map((i) => i.photo.rawUri), job.finishPhoto.rawUri],
      };

      if (prefs.saveToGallery) {
        await savePhotosToGallery(stampedMap.orderedUris);
      }

      const finalJob = await setStampedPhotosAndFinish(job.id, stampedMap);

      await shareOrderedJobBundle({
        job: finalJob,
        stampLang,
        socialTarget: prefs.socialTarget,
        onlineSynced: finalJob.syncStatus === 'synced',
      });

      Alert.alert('Finished & Locked 🔒', `${L.captionCopiedHint}`);
    } catch (err) {
      Alert.alert('Finish Error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onReshareLocked() {
    if (!job || !locked || busy) return;
    setBusy(true);
    try {
      await shareOrderedJobBundle({
        job,
        stampLang,
        socialTarget: prefs.socialTarget,
        onlineSynced: job.syncStatus === 'synced',
      });
    } finally {
      setBusy(false);
    }
  }

  function confirmDiscard() {
    if (!job || locked) return;
    Alert.alert(L.deletePendingJob, `Discard unfinished job ${job.jobRef} (${job.customerName})?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: async () => {
          await discardPendingJob(job.id);
          router.back();
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {jCode} · {job.jobType} {locked ? '🔒' : ''}
        </Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.banner, locked ? styles.bannerLocked : styles.bannerEditable]}>
          <Text style={[styles.bannerText, { color: locked ? '#15803D' : '#0369A1' }]}>
            {locked ? `🔒 ${L.lockedNotice}` : `✏️ ${L.editableNotice}`}
          </Text>
        </View>

        {/* Customer Name, Container, Plate & Note (Editable while Pending, Strictly Read-Only once Finished) */}
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>{L.customerLabel}</Text>
          <TextInput
            value={job.customerName}
            editable={!locked}
            onChangeText={(v) => adjustPendingJob(job.id, { customerName: v })}
            style={[styles.input, locked && styles.inputLocked]}
          />
          <Text style={styles.fieldLabel}>{L.containerLabel}</Text>
          <TextInput
            value={job.containerNumber ?? ''}
            editable={!locked}
            placeholder={L.containerPlaceholder}
            placeholderTextColor="#94A3B8"
            autoCapitalize="characters"
            onChangeText={(v) => adjustPendingJob(job.id, { containerNumber: v })}
            style={[styles.input, locked && styles.inputLocked]}
          />
          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>{L.plateLabel}</Text>
              <TextInput
                value={job.truckPlate}
                editable={!locked}
                onChangeText={(v) => adjustPendingJob(job.id, { truckPlate: v })}
                style={[styles.input, locked && styles.inputLocked]}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>{L.noteLabel}</Text>
              <TextInput
                value={job.note}
                editable={!locked}
                onChangeText={(v) => adjustPendingJob(job.id, { note: v })}
                style={[styles.input, locked && styles.inputLocked]}
              />
            </View>
          </View>
        </View>

        {/* Ordered Photo Batch: 1. Start -> 2. Items -> 3. Finish */}
        <Text style={styles.sectionTitle}>
          {L.orderedBatchTitle} ({1 + job.items.length + (job.finishPhoto ? 1 : 0)})
        </Text>

        {/* 1. Start Pic */}
        <View style={styles.photoCard}>
          <View style={styles.photoCardHead}>
            <Text style={styles.photoTitle}>
              1. {job.jobType === 'MUAT' ? L.beginMuat : L.beginBongkar} ·{' '}
              {formatClock(job.startPhoto.capturedAt)} · {job.startPhoto.photoCode || formatPhotoCode(jCode, 1)}
            </Text>
            {!locked && (
              <Pressable onPress={() => setRetakeTarget({ kind: 'start' })} style={styles.smallBtn}>
                <Text style={styles.smallBtnText}>🔄 {L.retakePhoto}</Text>
              </Pressable>
            )}
          </View>
          <View style={styles.photoPreviewBox}>
            <Image
              source={{ uri: job.startPhoto.stampedUri || job.startPhoto.rawUri }}
              style={styles.photoImg}
              resizeMode="cover"
            />
            {!job.startPhoto.stampedUri && (
              <View
                style={[
                  styles.previewStampPos,
                  stampConfig.position === 'top' ? { top: 8 } : { bottom: 8 },
                ]}
              >
                <StampOverlay
                  ptName={effectivePtName}
                  logoBase64={brand?.logo}
                  stampLang={stampLang}
                  stampConfig={stampConfig}
                  kind="start"
                  jobType={job.jobType}
                  customerName={job.customerName}
                  containerNumber={job.containerNumber}
                  truckPlate={job.truckPlate}
                  locationCode={job.locationCode}
                  capturedAt={job.startPhoto.capturedAt}
                  actorName={job.actorName}
                  jobRef={job.jobRef}
                  photoCode={job.startPhoto.photoCode || formatPhotoCode(jCode, 1)}
                  compact
                />
              </View>
            )}
          </View>
        </View>

        {/* 2. Single-Item Pics */}
        {job.items.map((it, idx) => {
          const itemPhotoCode = it.photo.photoCode || formatPhotoCode(jCode, idx + 2);
          return (
            <View key={it.id} style={styles.photoCard}>
              <View style={styles.photoCardHead}>
                <Text style={styles.photoTitle}>
                  2.{idx + 1} {it.action} · {formatClock(it.photo.capturedAt)} · {itemPhotoCode}
                </Text>
                {!locked && (
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable
                      onPress={() => setRetakeTarget({ kind: 'item', itemId: it.id })}
                      style={styles.smallBtn}
                    >
                      <Text style={styles.smallBtnText}>🔄 {L.retakePhoto}</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => deletePendingItem(job.id, it.id)}
                      style={[styles.smallBtn, { borderColor: '#FCA5A5' }]}
                    >
                      <Text style={[styles.smallBtnText, { color: '#DC2626' }]}>✕</Text>
                    </Pressable>
                  </View>
                )}
              </View>
              <View style={styles.photoPreviewBox}>
                <Image
                  source={{ uri: it.photo.stampedUri || it.photo.rawUri }}
                  style={styles.photoImg}
                  resizeMode="cover"
                />
                {!it.photo.stampedUri && (
                  <View
                    style={[
                      styles.previewStampPos,
                      stampConfig.position === 'top' ? { top: 8 } : { bottom: 8 },
                    ]}
                  >
                    <StampOverlay
                      ptName={effectivePtName}
                      logoBase64={brand?.logo}
                      stampLang={stampLang}
                      stampConfig={stampConfig}
                      kind="item"
                      jobType={job.jobType}
                      itemAction={it.action}
                      customerName={job.customerName}
                      containerNumber={job.containerNumber}
                      truckPlate={job.truckPlate}
                      locationCode={it.fromLocationCode}
                      toLocationCode={it.toLocationCode}
                      capturedAt={it.photo.capturedAt}
                      actorName={job.actorName}
                      jobRef={`${job.jobRef}-#${idx + 1}`}
                      photoCode={itemPhotoCode}
                      itemName={it.productName}
                      gradeName={it.gradeName}
                      qty={it.qty}
                      unit={it.unit}
                      compact
                    />
                  </View>
                )}
              </View>

              {!locked ? (
                <View style={styles.itemEditRow}>
                  <Pressable
                    onPress={() => setEditItemProductId(it.id)}
                    style={[styles.input, { flex: 1 }]}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A' }} numberOfLines={1}>
                      {it.productName}
                    </Text>
                  </Pressable>
                  <TextInput
                    value={String(it.qty)}
                    keyboardType="decimal-pad"
                    onChangeText={(v) => adjustPendingItem(job.id, it.id, { qty: Number(v) || 1 })}
                    style={[styles.input, { width: 70, textAlign: 'center', fontWeight: '800' }]}
                  />
                </View>
              ) : (
                <View style={styles.lockedItemFoot}>
                  <Text style={styles.meta}>
                    {it.productName} · {it.gradeName} · {formatQty(it.qty)} {it.unit} ({itemPhotoCode})
                    {it.missingQty && it.missingQty > 0 ? ` · ⚠️ Missing ${formatQty(it.missingQty)}` : ''}
                  </Text>
                </View>
              )}
            </View>
          );
        })}

        {!locked && (
          <Pressable
            onPress={() => router.replace({ pathname: '/(tabs)', params: { step: 'item', jobId: job.id } })}
            style={styles.dashedBtn}
          >
            <Text style={styles.dashedBtnText}>{L.addAnotherItem}</Text>
          </Pressable>
        )}

        {/* 3. Finish Pic */}
        <View style={styles.photoCard}>
          <View style={styles.photoCardHead}>
            <Text style={styles.photoTitle}>
              3. {job.jobType === 'MUAT' ? L.finishMuat : L.finishBongkar}
              {job.finishPhoto
                ? ` · ${formatClock(job.finishPhoto.capturedAt)} · ${job.finishPhoto.photoCode || formatPhotoCode(jCode, job.items.length + 2)}`
                : ''}
            </Text>
            {!locked && (
              <Pressable onPress={() => setRetakeTarget({ kind: 'finish' })} style={styles.smallBtn}>
                <Text style={styles.smallBtnText}>
                  {job.finishPhoto ? `🔄 ${L.retakePhoto}` : `📸 ${L.snapFinishNow}`}
                </Text>
              </Pressable>
            )}
          </View>
          {job.finishPhoto ? (
            <View style={styles.photoPreviewBox}>
              <Image
                source={{ uri: job.finishPhoto.stampedUri || job.finishPhoto.rawUri }}
                style={styles.photoImg}
                resizeMode="cover"
              />
              {!job.finishPhoto.stampedUri && (
                <View
                  style={[
                    styles.previewStampPos,
                    stampConfig.position === 'top' ? { top: 8 } : { bottom: 8 },
                  ]}
                >
                  <StampOverlay
                    ptName={effectivePtName}
                    logoBase64={brand?.logo}
                    stampLang={stampLang}
                    stampConfig={stampConfig}
                    kind="finish"
                    jobType={job.jobType}
                    customerName={job.customerName}
                    containerNumber={job.containerNumber}
                    truckPlate={job.truckPlate}
                    locationCode={job.locationCode}
                    capturedAt={job.finishPhoto.capturedAt}
                    actorName={job.actorName}
                    jobRef={job.jobRef}
                    photoCode={job.finishPhoto.photoCode || formatPhotoCode(jCode, job.items.length + 2)}
                    compact
                  />
                </View>
              )}
            </View>
          ) : (
            <Text style={[styles.meta, { padding: 14, textAlign: 'center' }]}>
              Tap &ldquo;{L.snapFinishNow}&rdquo; to capture the final truck departure / unloading complete photo.
            </Text>
          )}
        </View>

        {/* Minus-Stock Preview */}
        {shortagePreviews.length > 0 && (
          <View style={styles.warnBox}>
            <Text style={styles.warnTitle}>⚠️ {L.missingPreviewTitle}</Text>
            {shortagePreviews.map((msg, i) => (
              <Text key={i} style={styles.warnLine}>
                • {msg}
              </Text>
            ))}
          </View>
        )}

        {/* Formatted WhatsApp / Telegram Timeline Caption Preview */}
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>
            WhatsApp / Telegram Timeline ({stampLang.toUpperCase()})
          </Text>
          <Text style={styles.captionBox}>{captionPreview}</Text>
          {locked && job.driveFolderUrl && (
            <Pressable
              onPress={() => Linking.openURL(job.driveFolderUrl!)}
              style={styles.driveLinkBtn}
            >
              <Text style={styles.driveLinkText}>☁️ Open Owner Google Drive Folder</Text>
            </Pressable>
          )}
        </View>

        {/* Primary Action Button */}
        {locked ? (
          <Pressable disabled={busy} onPress={onReshareLocked} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>{busy ? '...' : `📤 ${L.reshareLocked}`}</Text>
          </Pressable>
        ) : (
          <>
            <Pressable
              disabled={busy}
              onPress={onSharePendingNotice}
              style={[styles.outlineBtn, { borderColor: '#D97706', backgroundColor: '#FFFBEB' }]}
            >
              <Text style={[styles.outlineBtnText, { color: '#B45309' }]}>
                ⏳ {L.sharePendingAnnouncement}
              </Text>
            </Pressable>
            <Pressable disabled={busy} onPress={onFinishAndSend} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>
                {busy ? 'Rendering & Syncing...' : `🔒 ${online ? L.finishLockSend : L.finishLockQueue}`}
              </Text>
            </Pressable>
            <Pressable onPress={confirmDiscard} style={styles.discardBtn}>
              <Text style={styles.discardBtnText}>{L.deletePendingJob}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      {/* Offscreen High-Res Timemark Burn-In Renderer */}
      <StampBatchRenderer ref={rendererRef} />

      {/* Inline Camera Retake Modal (Only usable while job is Pending) */}
      <Modal visible={!!retakeTarget} animationType="slide" onRequestClose={() => setRetakeTarget(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#0F172A' }}>
          <CameraView ref={retakeCameraRef} style={{ flex: 1 }} facing="back" />
          <View style={styles.retakeBar}>
            <Pressable onPress={() => setRetakeTarget(null)} style={styles.retakeCancel}>
              <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                if (!retakeTarget || !job) return;
                try {
                  const picked = await pickImageFromStorage();
                  if (!picked) return;
                  await swapPendingPhoto(job.id, retakeTarget, {
                    rawUri: picked.rawUri,
                    stampedUri: null,
                    capturedAt: picked.capturedAt,
                  });
                  setRetakeTarget(null);
                } catch (err) {
                  Alert.alert('Upload Error', err instanceof Error ? err.message : String(err));
                }
              }}
              style={styles.retakeCancel}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>📁 PNG / Photo</Text>
            </Pressable>
            <Pressable onPress={captureRetake} style={styles.retakeSnap}>
              <Text style={{ color: '#0F172A', fontWeight: '800', fontSize: 15 }}>📸 Capture</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>

      {/* Product Replacement Picker while Pending */}
      <ItemPickerModal
        visible={!!editItemProductId}
        products={products}
        onSelect={(prod: Product) => {
          if (editItemProductId) {
            const matchedGrade = grades.find((g) => g.id === prod.grade_id);
            adjustPendingItem(job.id, editItemProductId, {
              productId: prod.id,
              productName: prod.name,
              productCode: prod.barcode,
              unit: prod.unit,
              structured: prod.structured,
              gradeId: prod.grade_id,
              gradeName: matchedGrade?.name ?? L.standardGrade,
            });
          }
          setEditItemProductId(null);
        }}
        onClose={() => setEditItemProductId(null)}
      />
    </SafeAreaView>
  );
}

function ReadOnlyServerJobView({
  job,
  isWeb,
  onBack,
}: {
  job: TeamOvercamJobRow;
  isWeb: boolean;
  onBack: () => void;
}) {
  const locked = job.status === 'finished';
  const jCode = job.journal_code || job.job_ref;
  const startClock = `${formatStampDate(job.started_at)} ${formatClock(job.started_at)}`;
  const finishClock = job.finished_at
    ? `${formatStampDate(job.finished_at)} ${formatClock(job.finished_at)}`
    : null;

  const summaryLines = [
    `${jCode} · ${job.job_type} (${locked ? 'FINISHED' : 'PENDING'})`,
    `Customer: ${job.customer_name}${job.container_number ? ` [${job.container_number}]` : ''}${job.truck_plate ? ` (${job.truck_plate})` : ''}`,
    `Location: ${job.location_code} · Staff: ${job.actor_name}`,
    `Start: ${startClock}${finishClock ? ` · Finish: ${finishClock}` : ''}`,
    ...job.items.map((it, idx) => {
      const name = it.product_name ?? it.productName ?? 'Item';
      const grade = it.grade_name ?? it.gradeName ?? '';
      const qty = it.qty != null ? formatQty(it.qty) : '?';
      const unit = it.unit ?? '';
      const pCode = it.photo_code ?? it.photoCode ?? formatPhotoCode(jCode, idx + 2);
      return `${idx + 1}. ${it.action ?? ''} ${name}${grade ? ` (${grade})` : ''} = ${qty} ${unit} (${pCode})`;
    }),
    job.note ? `Note: ${job.note}` : '',
    job.drive_folder_url ? `Drive Folder: ${job.drive_folder_url}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.backBtn}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {jCode} · {job.job_type} {locked ? '🔒' : '⏱️'}
        </Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.banner, locked ? styles.bannerLocked : styles.bannerEditable]}>
          <Text style={[styles.bannerText, { color: locked ? '#15803D' : '#0369A1' }]}>
            {isWeb
              ? '👁️ Web Read-Only View — Photo proofs and edits remain strictly mobile-only.'
              : locked
                ? '🔒 Synced finished job from team server (Read-Only).'
                : '⏱️ Pending job synced from another phone (Read-Only on this device).'}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: '#0F172A' }}>
            {job.customer_name}
            {job.container_number ? ` [${job.container_number}]` : ''}
          </Text>
          <Text style={styles.meta}>
            Location: {job.location_code} · By: {job.actor_name}
            {job.truck_plate ? ` · Plate: ${job.truck_plate}` : ''}
          </Text>
          <Text style={styles.meta}>
            Start: {startClock}
            {finishClock ? ` · Finish: ${finishClock}` : ''}
          </Text>
          {job.note ? <Text style={{ fontSize: 12, color: '#334155' }}>Note: {job.note}</Text> : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.photoTitle}>Items ({job.items.length})</Text>
          {job.items.length === 0 ? (
            <Text style={styles.meta}>No items recorded on this job yet.</Text>
          ) : (
            job.items.map((it, idx) => {
              const name = it.product_name ?? it.productName ?? 'Item';
              const grade = it.grade_name ?? it.gradeName ?? '';
              const qty = it.qty != null ? formatQty(it.qty) : '?';
              const unit = it.unit ?? '';
              const pCode = it.photo_code ?? it.photoCode ?? formatPhotoCode(jCode, idx + 2);
              return (
                <View
                  key={`${pCode}-${idx}`}
                  style={{
                    paddingVertical: 7,
                    borderTopWidth: idx ? StyleSheet.hairlineWidth : 0,
                    borderTopColor: '#E2E8F0',
                    gap: 2,
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A' }}>
                    {idx + 1}. {name}
                    {grade ? ` (Grade ${grade})` : ''}
                  </Text>
                  <Text style={styles.meta}>
                    {it.action ?? job.job_type} · {qty} {unit} · Photo Code: {pCode}
                  </Text>
                </View>
              );
            })
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.photoTitle}>Drive Photo Proof Index ({job.photos.length})</Text>
          {job.photos.length === 0 ? (
            <Text style={styles.meta}>No Drive photo metadata synced for this job yet.</Text>
          ) : (
            job.photos.map((p, idx) => (
              <View
                key={p.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  paddingVertical: 8,
                  borderTopWidth: idx ? StyleSheet.hairlineWidth : 0,
                  borderTopColor: '#E2E8F0',
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F172A' }}>
                    {p.photo_code} · {p.phase.toUpperCase()} ({p.direction})
                  </Text>
                  <Text style={styles.meta} numberOfLines={2}>
                    {p.item_name || p.filename || 'Proof image'}
                    {p.qty != null ? ` · ${formatQty(p.qty)} ${p.unit ?? ''}` : ''}
                  </Text>
                  <Text style={styles.meta}>
                    {p.captured_at ? `${formatStampDate(p.captured_at)} ${formatClock(p.captured_at)} · ` : ''}
                    Drive: {p.upload_status}
                  </Text>
                </View>
                {p.drive_web_view_link && (
                  <Pressable
                    onPress={() => Linking.openURL(p.drive_web_view_link!)}
                    style={[styles.smallBtn, { borderColor: '#0284C7', backgroundColor: '#E0F2FE' }]}
                  >
                    <Text style={[styles.smallBtnText, { color: '#0369A1' }]}>Open Photo →</Text>
                  </Pressable>
                )}
              </View>
            ))
          )}

          {job.drive_folder_url && (
            <Pressable
              onPress={() => Linking.openURL(job.drive_folder_url!)}
              style={styles.driveLinkBtn}
            >
              <Text style={styles.driveLinkText}>☁️ Open Owner Google Drive Folder</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Timeline Summary</Text>
          <Text style={styles.captionBox}>{summaryLines}</Text>
          <Pressable
            onPress={() => shareTextReport(summaryLines, `OverCam ${jCode}`)}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>📤 Copy / Share Read-Only Summary</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: { padding: 6 },
  backText: { fontSize: 20, fontWeight: '800', color: '#0F172A' },
  headerTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A', flex: 1, textAlign: 'center' },
  content: { padding: 14, gap: 12, paddingBottom: 40 },
  banner: { padding: 11, borderRadius: 12, borderWidth: 1 },
  bannerEditable: { backgroundColor: '#F0F9FF', borderColor: '#7DD3FC' },
  bannerLocked: { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' },
  bannerText: { fontSize: 12, fontWeight: '700', lineHeight: 17 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 13,
    gap: 8,
  },
  row2: { flexDirection: 'row', gap: 8 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#475569' },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: '#0F172A',
    fontWeight: '600',
  },
  inputLocked: { opacity: 0.72, backgroundColor: '#F1F5F9' },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  photoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  photoCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  photoTitle: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  smallBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  smallBtnText: { fontSize: 11, fontWeight: '700', color: '#334155' },
  photoPreviewBox: { height: 220, backgroundColor: '#0F172A', position: 'relative' },
  photoImg: { width: '100%', height: '100%' },
  previewStampPos: { position: 'absolute', left: 8, right: 8 },
  itemEditRow: { flexDirection: 'row', gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  lockedItemFoot: { padding: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  meta: { fontSize: 12, color: '#64748B' },
  dashedBtn: {
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#0284C7',
    alignItems: 'center',
  },
  dashedBtnText: { color: '#0284C7', fontWeight: '800', fontSize: 13 },
  warnBox: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  warnTitle: { fontSize: 13, fontWeight: '800', color: '#92400E' },
  warnLine: { fontSize: 12, color: '#78350F' },
  captionBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 10,
    fontSize: 12,
    color: '#0F172A',
    lineHeight: 18,
  },
  driveLinkBtn: {
    backgroundColor: '#E0F2FE',
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  driveLinkText: { color: '#0369A1', fontWeight: '800', fontSize: 12 },
  primaryBtn: {
    backgroundColor: '#0284C7',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  outlineBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  outlineBtnText: { color: '#334155', fontWeight: '700' },
  discardBtn: {
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    alignItems: 'center',
  },
  discardBtnText: { color: '#DC2626', fontSize: 13, fontWeight: '700' },
  retakeBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 18,
    backgroundColor: '#0F172A',
  },
  retakeCancel: { paddingHorizontal: 14, paddingVertical: 10 },
  retakeSnap: { backgroundColor: '#FFFFFF', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 999 },
});

import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { extractTextFromImage } from 'expo-text-extractor';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Linking,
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
import { StampOverlay } from '../../components/StampOverlay';
import { listTeamOvercamJobs } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { tr } from '../../lib/i18n';
import { pickImageFromStorage } from '../../lib/imageRead';
import { effectiveJobJournalCode, formatClock, formatStampDate } from '../../lib/jobLogic';
import { formatPhotoCode } from '../../lib/journalCode';
import { useJobs } from '../../lib/jobsStore';
import { matchProducts } from '../../lib/match';
import type { JobItemAction, JobType, Product, TeamOvercamJobRow } from '../../lib/types';

type SubPanel = 'start' | 'item' | 'finish';
type CaptureMode = 'photo' | 'barcode' | 'ocr';

function stockOverseePortalUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.origin}/Stock-Overseee/`;
  }
  return 'https://stock-overseee.vercel.app/Stock-Overseee/';
}

function WebReadOnlyCameraPortal() {
  const { online, profile, effectivePtName } = useAuth();
  const router = useRouter();
  const [jobs, setJobs] = useState<TeamOvercamJobRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const data = await listTeamOvercamJobs(120);
      setJobs(data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      if (online) load();
      else setLoading(false);
    }, 0);
    return () => clearTimeout(t);
  }, [online, load]);

  const stats = useMemo(() => {
    const customers = new Set<string>();
    let pending = 0;
    let finished = 0;
    for (const j of jobs) {
      if (j.status === 'pending') pending += 1;
      else finished += 1;
      const c = j.customer_name?.trim().toLowerCase();
      if (c) customers.add(c);
    }
    return { total: jobs.length, pending, finished, customers: customers.size };
  }, [jobs]);

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 14,
          paddingVertical: 10,
          backgroundColor: '#FFFFFF',
          borderBottomWidth: 1,
          borderBottomColor: '#E2E8F0',
        }}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: '#0F172A' }}>
            OverCam Web · Read-Only Monitor
          </Text>
          <Text style={{ fontSize: 12, color: '#64748B' }}>
            {effectivePtName || 'Team'} · {profile?.display_name || 'Staff'}
          </Text>
        </View>
        <Pressable
          onPress={load}
          style={[styles.smallChip, { borderColor: '#0284C7', backgroundColor: '#E0F2FE' }]}
        >
          <Text style={{ fontSize: 12, fontWeight: '800', color: '#0369A1' }}>
            {loading ? 'Loading...' : '⟳ Refresh'}
          </Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.controlsContent}>
        <View
          style={{
            backgroundColor: '#E0F2FE',
            borderColor: '#0284C7',
            borderWidth: 1,
            borderRadius: 14,
            padding: 14,
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 15, fontWeight: '800', color: '#0369A1' }}>
            📷 Camera & Photo Proofs Stay Mobile-Only
          </Text>
          <Text style={{ fontSize: 13, color: '#0F172A', lineHeight: 19 }}>
            OverCam Web is strictly read-only: no camera capture, no image upload, and no job creation on browsers. View real team proof-of-work jobs, Drive photo links, and customer records here, or use Stock Overseee Web to key in paper movements &amp; master data.
          </Text>
          <Pressable
            onPress={() => Linking.openURL(stockOverseePortalUrl())}
            style={[styles.shutterBtn, { backgroundColor: '#0369A1', marginTop: 4 }]}
          >
            <Text style={styles.shutterText}>Open Stock Overseee Web (Paper Entry &amp; Master Data) →</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[
            { label: 'Server Jobs', value: stats.total, color: '#0284C7' },
            { label: 'Pending', value: stats.pending, color: '#D97706' },
            { label: 'Finished 🔒', value: stats.finished, color: '#15803D' },
            { label: 'Customers', value: stats.customers, color: '#6A1B9A' },
          ].map((tile) => (
            <View
              key={tile.label}
              style={{
                flex: 1,
                minWidth: 120,
                backgroundColor: '#FFFFFF',
                borderRadius: 12,
                borderWidth: 1,
                borderColor: '#E2E8F0',
                padding: 12,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B' }}>{tile.label}</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', color: tile.color }}>{tile.value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.row2}>
          <Pressable onPress={() => router.push('/(tabs)/jobs')} style={[styles.choiceBtn, styles.choiceBongkar]}>
            <Text style={styles.choiceText}>📋 Pending &amp; Daily Report</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/(tabs)/missing')} style={[styles.choiceBtn, styles.choiceMuat]}>
            <Text style={styles.choiceText}>⚠️ Missing Qty</Text>
          </Pressable>
        </View>

        {err && <Text style={{ color: '#DC2626', fontWeight: '700' }}>{err}</Text>}

        <Text style={styles.sectionHint}>Recent Mobile Jobs ({jobs.length})</Text>
        {jobs.slice(0, 12).map((j) => (
          <Pressable
            key={j.id}
            onPress={() => router.push(`/job/${j.id}`)}
            style={styles.truckRow}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.truckTitle}>
                {j.status === 'finished' ? '🔒' : '⏱️'} {j.customer_name}
                {j.container_number ? ` [${j.container_number}]` : ''}
              </Text>
              <Text style={styles.truckMeta}>
                {j.journal_code || j.job_ref} · {j.job_type} · {j.location_code} · {j.item_count} item(s) ·{' '}
                {formatStampDate(j.started_at)} {formatClock(j.started_at)}
              </Text>
              <Text style={styles.truckMeta}>By {j.actor_name}</Text>
            </View>
            {j.drive_folder_url && (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  Linking.openURL(j.drive_folder_url!);
                }}
                style={[styles.smallChip, { borderColor: '#0284C7', backgroundColor: '#E0F2FE' }]}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: '#0369A1' }}>☁️ Drive</Text>
              </Pressable>
            )}
          </Pressable>
        ))}

        {!loading && jobs.length === 0 && (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No mobile OverCam jobs recorded for this team yet.</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

export default function CameraScreen() {
  if (Platform.OS === 'web') {
    return <WebReadOnlyCameraPortal />;
  }
  return <MobileCameraScreen />;
}

function MobileCameraScreen() {
  const {
    profile,
    brand,
    online,
    locations,
    products,
    grades,
    stampLang,
    stampConfig,
    effectivePtName,
    prefs,
  } = useAuth();
  const { pendingJobs, startJob, addItemToJob, swapPendingPhoto } = useJobs();
  const L = tr(prefs.uiLang);
  const router = useRouter();
  const params = useLocalSearchParams<{ step?: string; jobId?: string }>();

  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [subPanel, setSubPanel] = useState<SubPanel>('start');
  const [captureMode, setCaptureMode] = useState<CaptureMode>('photo');
  const [torch, setTorch] = useState(false);
  const [busy, setBusy] = useState(false);

  // Sub-Panel 1: Load / Unload (Start Job)
  const [jobType, setJobType] = useState<JobType>('MUAT');
  const [customerName, setCustomerName] = useState('');
  const [containerNumber, setContainerNumber] = useState('');
  const [truckPlate, setTruckPlate] = useState('');
  const [note, setNote] = useState('');
  const [locationId, setLocationId] = useState<string>('');

  // Sub-Panel 2: Single Item Pic
  const [itemTargetJobId, setItemTargetJobId] = useState<string>('');
  const [itemAction, setItemAction] = useState<JobItemAction>('OUT');
  const [toLocationId, setToLocationId] = useState<string>('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedGradeId, setSelectedGradeId] = useState<string | null>(null);
  const [qtyText, setQtyText] = useState('1');
  const [pickerVisible, setPickerVisible] = useState(false);

  // Sub-Panel 3: Finish Truck (MANDATORY truck selection before shutter unlocks!)
  const [finishTargetJobId, setFinishTargetJobId] = useState<string | null>(null);

  const lastBarcodeAt = useRef(0);

  // Sync default location
  useEffect(() => {
    if (!locationId && locations.length > 0) setLocationId(locations[0].id);
    if (!toLocationId && locations.length > 1) setToLocationId(locations[1].id);
  }, [locations, locationId, toLocationId]);

  // Honor navigation shortcuts from Pending Panel (e.g. jump to Finish Pic for a specific truck)
  useEffect(() => {
    if (params.step === 'finish') {
      setSubPanel('finish');
      if (params.jobId) setFinishTargetJobId(params.jobId);
    } else if (params.step === 'item') {
      setSubPanel('item');
      if (params.jobId) setItemTargetJobId(params.jobId);
    }
  }, [params.step, params.jobId]);

  // Keep itemTargetJobId pointing at a valid pending job
  const activeItemJob = pendingJobs.find((j) => j.id === itemTargetJobId) ?? pendingJobs[0] ?? null;
  const activeFinishJob = pendingJobs.find((j) => j.id === finishTargetJobId) ?? null;
  const activeLoc = locations.find((l) => l.id === locationId) ?? locations[0] ?? null;
  const destLoc = locations.find((l) => l.id === toLocationId && l.id !== activeItemJob?.locationId) ??
    locations.find((l) => l.id !== activeItemJob?.locationId) ?? null;

  const gradeName = selectedGradeId
    ? grades.find((g) => g.id === selectedGradeId)?.name ?? L.standardGrade
    : L.standardGrade;

  function onBarcodeScanned(result: BarcodeScanningResult) {
    if (captureMode !== 'barcode') return;
    const now = Date.now();
    if (now - lastBarcodeAt.current < 1600) return;
    lastBarcodeAt.current = now;

    const code = result.data?.trim();
    if (!code) return;
    const exact = products.find((p) => p.barcode.toLowerCase() === code.toLowerCase());
    if (exact) {
      setSelectedProduct(exact);
      setSubPanel('item');
      setCaptureMode('photo');
      Alert.alert('Barcode Matched', `${exact.name}\n(${exact.barcode})`);
    } else {
      const fuzzy = matchProducts([code], products, 1)[0];
      if (fuzzy) {
        setSelectedProduct(fuzzy.product);
        setSubPanel('item');
        setCaptureMode('photo');
        Alert.alert('Closest Match', fuzzy.product.name);
      } else {
        Alert.alert('Not Found', `No product matched barcode "${code}".`);
      }
    }
  }

  async function runLabelOcr() {
    if (!cameraRef.current || busy) return;
    setBusy(true);
    try {
      const shot = await cameraRef.current.takePictureAsync({ quality: 0.7 });
      if (!shot?.uri) return;
      const lines = await extractTextFromImage(shot.uri);
      const text = (lines ?? []).join(' ').trim();
      if (!text) {
        Alert.alert('Label OCR', 'No readable text detected. Try closer with better light.');
        return;
      }
      const best = matchProducts(lines ?? [text], products, 3);
      if (best.length > 0) {
        setSelectedProduct(best[0].product);
        setSubPanel('item');
        setCaptureMode('photo');
        Alert.alert('Label Matched', `${best[0].product.name}\n\nOCR: ${text.slice(0, 90)}`);
      } else {
        Alert.alert('Label OCR', `Could not match "${text.slice(0, 80)}". Pick from search instead.`);
        setPickerVisible(true);
      }
    } catch (err) {
      Alert.alert('OCR Error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function snapRawPhoto(): Promise<{ rawUri: string; capturedAt: string } | null> {
    if (!cameraRef.current) return null;
    const pic = await cameraRef.current.takePictureAsync({ quality: 0.85, skipProcessing: false });
    if (!pic?.uri) return null;
    const resized = await ImageManipulator.manipulateAsync(
      pic.uri,
      [{ resize: { width: 1400 } }],
      { compress: 0.86, format: ImageManipulator.SaveFormat.JPEG },
    );
    return { rawUri: resized.uri, capturedAt: new Date().toISOString() };
  }

  async function submitCapturedPhoto(photo: { rawUri: string; capturedAt: string }) {
    if (subPanel === 'start') {
      if (!activeLoc) {
        Alert.alert('No Location', 'Your account has no active location assigned in Stock Oversee.');
        return;
      }
      if (!customerName.trim()) {
        Alert.alert('Customer Name Required', 'Please enter Customer / Supplier Name before starting.');
        return;
      }
      const job = await startJob({
        jobType,
        locationId: activeLoc.id,
        locationCode: activeLoc.code,
        customerName,
        containerNumber,
        truckPlate,
        note,
        startPhoto: { rawUri: photo.rawUri, stampedUri: null, capturedAt: photo.capturedAt },
      });
      setItemTargetJobId(job.id);
      setItemAction(job.jobType === 'BONGKAR' ? 'IN' : 'OUT');
      setCustomerName('');
      setContainerNumber('');
      setTruckPlate('');
      setNote('');
      setSubPanel('item');
      Alert.alert(
        'Job Added to Pending',
        `${job.journalCode || job.jobRef} · ${job.customerName}\nNow snap 1st Item photo or open Pending.`,
      );
      return;
    }

    if (subPanel === 'item') {
      if (!activeItemJob) {
        Alert.alert('No Pending Job', L.noPendingForItem);
        return;
      }
      if (!selectedProduct) {
        setPickerVisible(true);
        return;
      }
      const parsedQty = Number(qtyText.replace(',', '.'));
      if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
        Alert.alert('Invalid Quantity', 'Enter a quantity greater than 0.');
        return;
      }
      const effAction: JobItemAction =
        activeItemJob.jobType === 'BONGKAR'
          ? 'IN'
          : itemAction === 'TRANSFER' && destLoc
            ? 'TRANSFER'
            : 'OUT';

      await addItemToJob(activeItemJob.id, {
        action: effAction,
        productId: selectedProduct.id,
        productName: selectedProduct.name,
        productCode: selectedProduct.barcode,
        unit: selectedProduct.unit,
        structured: selectedProduct.structured,
        gradeId: selectedGradeId,
        gradeName,
        qty: parsedQty,
        fromLocationId: activeItemJob.locationId,
        fromLocationCode: activeItemJob.locationCode,
        toLocationId: effAction === 'TRANSFER' && destLoc ? destLoc.id : null,
        toLocationCode: effAction === 'TRANSFER' && destLoc ? destLoc.code : null,
        photo: { rawUri: photo.rawUri, stampedUri: null, capturedAt: photo.capturedAt },
      });
      setSelectedProduct(null);
      setQtyText('1');
      Alert.alert(
        'Item Attached',
        `Added ${parsedQty} ${selectedProduct.unit} ${selectedProduct.name} to ${activeItemJob.customerName}.`,
      );
      return;
    }

    if (!activeFinishJob) {
      Alert.alert('Pick Truck First', L.pickTruckToFinish);
      return;
    }
    await swapPendingPhoto(
      activeFinishJob.id,
      { kind: 'finish' },
      { rawUri: photo.rawUri, stampedUri: null, capturedAt: photo.capturedAt },
    );
    const finishedId = activeFinishJob.id;
    setFinishTargetJobId(null);
    router.push(`/job/${finishedId}`);
  }

  async function handleUploadStoragePhoto() {
    if (busy) return;
    setBusy(true);
    try {
      const scanInfo = subPanel === 'item' && !selectedProduct;
      const picked = await pickImageFromStorage({ scanInfo });
      if (!picked) return;

      if (picked.barcodes.length > 0 && subPanel === 'item' && !selectedProduct) {
        const code = picked.barcodes[0];
        const exact = products.find((p) => p.barcode.toLowerCase() === code.toLowerCase());
        const matched = exact ?? matchProducts([code], products, 1)[0]?.product ?? null;
        if (matched) {
          setSelectedProduct(matched);
          Alert.alert('Barcode Matched', `${matched.name}\nPhoto ready — tap Upload/Attach or shutter.`);
          return;
        }
      }

      if (picked.textBlocks.length > 0 && subPanel === 'item' && !selectedProduct) {
        const best = matchProducts(picked.textBlocks, products, 3);
        if (best.length > 0) {
          setSelectedProduct(best[0].product);
          Alert.alert('Photo OCR Matched', `${best[0].product.name}\nVerify qty & submit photo.`);
          return;
        }
      }

      await submitCapturedPhoto({ rawUri: picked.rawUri, capturedAt: picked.capturedAt });
    } catch (err) {
      Alert.alert('Upload Error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handlePrimaryShutter() {
    if (busy) return;
    if (Platform.OS !== 'web' && !permission?.granted) {
      requestPermission();
      return;
    }
    if (captureMode === 'ocr') {
      await runLabelOcr();
      return;
    }
    setBusy(true);
    try {
      const photo = await snapRawPhoto();
      if (!photo) {
        Alert.alert('No Camera Photo', 'Use "PNG / Photo" button to upload an image from storage.');
        return;
      }
      await submitCapturedPhoto(photo);
    } finally {
      setBusy(false);
    }
  }

  const nowIso = new Date().toISOString();
  const showOverlay =
    subPanel === 'start' ||
    (subPanel === 'item' && !!activeItemJob) ||
    (subPanel === 'finish' && !!activeFinishJob);
  const cameraReady = !!permission?.granted;

  const canTransfer =
    activeItemJob?.jobType === 'MUAT' &&
    locations.length > 1 &&
    (profile?.role !== 'staff' || profile?.can_transfer);

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      {/* Top Bar: Sub-Panel Switcher + Online Pill */}
      <View style={styles.topHeader}>
        <View style={styles.subTabs}>
          {(
            [
              ['start', L.subStart],
              ['item', L.subItem],
              ['finish', L.subFinish],
            ] as [SubPanel, string][]
          ).map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => setSubPanel(key)}
              style={[styles.subTab, subPanel === key && styles.subTabActive]}
            >
              <Text style={[styles.subTabText, subPanel === key && styles.subTabTextActive]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={[styles.netDot, { backgroundColor: online ? '#10B981' : '#F59E0B' }]} />
      </View>

      {/* Live Camera Viewfinder (with Storage Photo / Web fallback) */}
      <View style={styles.cameraWrap}>
        {cameraReady ? (
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={
              captureMode === 'barcode'
                ? { barcodeTypes: ['qr', 'ean13', 'ean8', 'code128', 'code39', 'upc_a', 'upc_e'] }
                : undefined
            }
            onBarcodeScanned={captureMode === 'barcode' ? onBarcodeScanned : undefined}
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 16, gap: 10 }]}>
            <Text style={{ color: '#E2E8F0', textAlign: 'center', fontWeight: '700', fontSize: 13 }}>
              {Platform.OS === 'web'
                ? 'Browser mode: use PNG / Photo below or enable webcam access'
                : L.cameraPermNeeded}
            </Text>
            <Pressable onPress={requestPermission} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>{L.grantCamera}</Text>
            </Pressable>
          </View>
        )}

        {/* Viewfinder Top Mode Pills + Flash */}
        <View style={styles.vfTopBar}>
          <View style={styles.modePillGroup}>
            {(
              [
                ['photo', L.modePhoto],
                ['barcode', L.modeBarcode],
                ['ocr', L.modeOcr],
              ] as [CaptureMode, string][]
            ).map(([m, lbl]) => (
              <Pressable
                key={m}
                onPress={() => setCaptureMode(m)}
                style={[styles.modePill, captureMode === m && styles.modePillActive]}
              >
                <Text style={[styles.modePillText, captureMode === m && styles.modePillTextActive]}>{lbl}</Text>
              </Pressable>
            ))}
          </View>
          {cameraReady && (
            <Pressable onPress={() => setTorch((v) => !v)} style={styles.flashBtn}>
              <Ionicons name={torch ? 'flash' : 'flash-off'} size={18} color="#FFFFFF" />
            </Pressable>
          )}
        </View>

        {/* Live Stamp Overlay Preview (or Finish Truck Unlock Prompt) */}
        <View
          style={[
            styles.stampPositioner,
            stampConfig.position === 'top' ? { top: 52 } : { bottom: 10 },
          ]}
        >
          {showOverlay ? (
            <StampOverlay
              ptName={effectivePtName}
              logoBase64={brand?.logo}
              stampLang={stampLang}
              stampConfig={stampConfig}
              kind={subPanel}
              jobType={
                subPanel === 'start'
                  ? jobType
                  : subPanel === 'item'
                    ? activeItemJob!.jobType
                    : activeFinishJob!.jobType
              }
              itemAction={
                subPanel === 'item'
                  ? activeItemJob?.jobType === 'BONGKAR'
                    ? 'IN'
                    : itemAction
                  : undefined
              }
              customerName={
                subPanel === 'start'
                  ? customerName.trim() || L.customerPlaceholder
                  : subPanel === 'item'
                    ? activeItemJob!.customerName
                    : activeFinishJob!.customerName
              }
              containerNumber={
                subPanel === 'start'
                  ? containerNumber
                  : subPanel === 'item'
                    ? activeItemJob!.containerNumber
                    : activeFinishJob!.containerNumber
              }
              truckPlate={
                subPanel === 'start'
                  ? truckPlate
                  : subPanel === 'item'
                    ? activeItemJob!.truckPlate
                    : activeFinishJob!.truckPlate
              }
              locationCode={
                subPanel === 'start'
                  ? activeLoc?.code ?? 'LOC'
                  : subPanel === 'item'
                    ? activeItemJob!.locationCode
                    : activeFinishJob!.locationCode
              }
              toLocationCode={destLoc?.code}
              capturedAt={nowIso}
              actorName={profile?.display_name ?? 'Staff'}
              jobRef={
                subPanel === 'start'
                  ? '#NEW'
                  : subPanel === 'item'
                    ? `${activeItemJob!.jobRef}-#${activeItemJob!.items.length + 1}`
                    : activeFinishJob!.jobRef
              }
              photoCode={
                subPanel === 'start'
                  ? undefined
                  : subPanel === 'item'
                    ? formatPhotoCode(
                        effectiveJobJournalCode(activeItemJob!),
                        activeItemJob!.items.length + 2,
                      )
                    : formatPhotoCode(
                        effectiveJobJournalCode(activeFinishJob!),
                        activeFinishJob!.items.length + 2,
                      )
              }
              itemName={selectedProduct?.name}
              gradeName={gradeName}
              qty={Number(qtyText) || 1}
              unit={selectedProduct?.unit}
              compact
            />
          ) : (
            <View style={styles.lockPrompt}>
              <Text style={styles.lockPromptText}>👇 {L.pickTruckToFinish}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Bottom Interactive Sub-Panel Sheet */}
      <ScrollView
        style={styles.controlsScroll}
        contentContainerStyle={styles.controlsContent}
        keyboardShouldPersistTaps="handled"
      >
        {Platform.OS === 'web' && (
          <View
            style={{
              backgroundColor: '#EFF6FF',
              borderColor: '#93C5FD',
              borderWidth: 1,
              borderRadius: 10,
              paddingHorizontal: 10,
              paddingVertical: 7,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#1E40AF' }}>
              Web / PC Mode · Does not take a bound phone slot · Stock sync notes auto-tag &quot;Updated with WEB&quot;.
            </Text>
          </View>
        )}
        {subPanel === 'start' && (
          <>
            <View style={styles.row2}>
              <Pressable
                onPress={() => setJobType('MUAT')}
                style={[styles.choiceBtn, jobType === 'MUAT' && styles.choiceMuat]}
              >
                <Text style={styles.choiceText}>🚛 {L.beginMuat}</Text>
              </Pressable>
              <Pressable
                onPress={() => setJobType('BONGKAR')}
                style={[styles.choiceBtn, jobType === 'BONGKAR' && styles.choiceBongkar]}
              >
                <Text style={styles.choiceText}>📥 {L.beginBongkar}</Text>
              </Pressable>
            </View>

            <TextInput
              value={customerName}
              onChangeText={setCustomerName}
              placeholder={L.customerPlaceholder}
              placeholderTextColor="#94A3B8"
              style={styles.input}
            />

            <TextInput
              value={containerNumber}
              onChangeText={setContainerNumber}
              placeholder={L.containerPlaceholder}
              placeholderTextColor="#94A3B8"
              autoCapitalize="characters"
              style={styles.input}
            />

            <View style={styles.row2}>
              <TextInput
                value={truckPlate}
                onChangeText={setTruckPlate}
                placeholder={L.platePlaceholder}
                placeholderTextColor="#94A3B8"
                style={[styles.input, { flex: 1 }]}
              />
              <View style={styles.locChips}>
                {locations.slice(0, 3).map((loc) => (
                  <Pressable
                    key={loc.id}
                    onPress={() => setLocationId(loc.id)}
                    style={[styles.smallChip, locationId === loc.id && styles.smallChipActive]}
                  >
                    <Text style={[styles.smallChipText, locationId === loc.id && styles.smallChipTextActive]}>
                      {loc.code}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={L.notePlaceholder}
              placeholderTextColor="#94A3B8"
              style={styles.input}
            />
          </>
        )}

        {subPanel === 'item' && (
          <>
            {!activeItemJob ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>{L.noPendingForItem}</Text>
              </View>
            ) : (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {pendingJobs.map((j) => (
                    <Pressable
                      key={j.id}
                      onPress={() => setItemTargetJobId(j.id)}
                      style={[styles.smallChip, activeItemJob.id === j.id && styles.smallChipActive]}
                    >
                      <Text style={[styles.smallChipText, activeItemJob.id === j.id && styles.smallChipTextActive]}>
                        {j.jobType} · {j.customerName}
                        {j.containerNumber?.trim() ? ` [${j.containerNumber.trim()}]` : ''} ({j.items.length})
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>

                {activeItemJob.jobType === 'MUAT' && canTransfer && (
                  <View style={styles.row2}>
                    <Pressable
                      onPress={() => setItemAction('OUT')}
                      style={[styles.smallChip, { flex: 1, alignItems: 'center' }, itemAction !== 'TRANSFER' && styles.smallChipActive]}
                    >
                      <Text style={[styles.smallChipText, itemAction !== 'TRANSFER' && styles.smallChipTextActive]}>
                        {L.actOUT}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setItemAction('TRANSFER')}
                      style={[styles.smallChip, { flex: 1, alignItems: 'center' }, itemAction === 'TRANSFER' && styles.smallChipActive]}
                    >
                      <Text style={[styles.smallChipText, itemAction === 'TRANSFER' && styles.smallChipTextActive]}>
                        {L.actTRANSFER} → {destLoc?.code ?? ''}
                      </Text>
                    </Pressable>
                  </View>
                )}

                <Pressable onPress={() => setPickerVisible(true)} style={styles.pickerBtn}>
                  <Text style={styles.pickerBtnText} numberOfLines={1}>
                    {selectedProduct ? `📦 ${selectedProduct.name}` : `🔍 ${L.pickItemBtn}`}
                  </Text>
                  <Text style={styles.pickerHint}>{L.singleItemHint}</Text>
                </Pressable>

                <View style={styles.row2}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    <Pressable
                      onPress={() => setSelectedGradeId(null)}
                      style={[styles.smallChip, selectedGradeId === null && styles.smallChipActive]}
                    >
                      <Text style={[styles.smallChipText, selectedGradeId === null && styles.smallChipTextActive]}>
                        {L.standardGrade}
                      </Text>
                    </Pressable>
                    {grades.map((g) => (
                      <Pressable
                        key={g.id}
                        onPress={() => setSelectedGradeId(g.id)}
                        style={[styles.smallChip, selectedGradeId === g.id && styles.smallChipActive]}
                      >
                        <Text style={[styles.smallChipText, selectedGradeId === g.id && styles.smallChipTextActive]}>
                          {g.name}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                  <TextInput
                    value={qtyText}
                    onChangeText={setQtyText}
                    keyboardType="decimal-pad"
                    placeholder={L.qtyLabel}
                    style={[styles.input, { width: 84, textAlign: 'center', fontWeight: '800' }]}
                  />
                </View>
              </>
            )}
          </>
        )}

        {subPanel === 'finish' && (
          <View style={{ gap: 8 }}>
            <Text style={styles.sectionHint}>{L.pickTruckToFinish}</Text>
            {pendingJobs.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>{L.noPendingJobs}</Text>
              </View>
            ) : (
              pendingJobs.map((j) => {
                const selected = finishTargetJobId === j.id;
                const mins = Math.max(0, Math.round((Date.now() - new Date(j.createdAt).getTime()) / 60000));
                const jCode = effectiveJobJournalCode(j);
                const ctr = j.containerNumber?.trim() ? ` [${j.containerNumber.trim()}]` : '';
                return (
                  <Pressable
                    key={j.id}
                    onPress={() => setFinishTargetJobId(j.id)}
                    style={[styles.truckRow, selected && styles.truckRowSelected]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.truckTitle}>
                        [{j.jobType}] {j.customerName}
                        {ctr} {j.truckPlate ? `(${j.truckPlate})` : ''}
                      </Text>
                      <Text style={styles.truckMeta}>
                        {jCode} · {j.items.length} item(s) · {mins}m · {j.locationCode}
                      </Text>
                    </View>
                    <Ionicons
                      name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={24}
                      color={selected ? '#0284C7' : '#94A3B8'}
                    />
                  </Pressable>
                );
              })
            )}
          </View>
        )}

        {/* Primary Shutter + Storage PNG / Photo Upload Row */}
        <View style={styles.row2}>
          <Pressable
            onPress={handlePrimaryShutter}
            disabled={
              busy ||
              !cameraReady ||
              (subPanel === 'finish' && !activeFinishJob && captureMode !== 'ocr') ||
              (subPanel === 'item' && !activeItemJob && captureMode !== 'ocr')
            }
            style={[
              styles.shutterBtn,
              { flex: 1 },
              (busy ||
                !cameraReady ||
                (subPanel === 'finish' && !activeFinishJob && captureMode !== 'ocr') ||
                (subPanel === 'item' && !activeItemJob && captureMode !== 'ocr')) &&
                styles.shutterDisabled,
            ]}
          >
            <Text style={styles.shutterText}>
              {busy
                ? '...'
                : captureMode === 'ocr'
                  ? `🔎 ${L.modeOcr}`
                  : subPanel === 'start'
                    ? `📸 ${jobType === 'MUAT' ? L.snapBeginMuat : L.snapBeginBongkar}`
                    : subPanel === 'item'
                      ? `📸 ${L.snapItemBtn}`
                      : activeFinishJob
                        ? `🏁 ${L.snapFinishFor}: ${activeFinishJob.customerName}`
                        : L.selectTruckFirst}
            </Text>
          </Pressable>
          <Pressable
            onPress={handleUploadStoragePhoto}
            disabled={
              busy ||
              (subPanel === 'finish' && !activeFinishJob) ||
              (subPanel === 'item' && !activeItemJob)
            }
            style={[
              styles.shutterBtn,
              { backgroundColor: '#334155', paddingHorizontal: 14 },
              (busy || (subPanel === 'finish' && !activeFinishJob) || (subPanel === 'item' && !activeItemJob)) &&
                styles.shutterDisabled,
            ]}
          >
            <Text style={styles.shutterText}>📁 PNG</Text>
          </Pressable>
        </View>
      </ScrollView>

      <ItemPickerModal
        visible={pickerVisible}
        products={products}
        onSelect={(prod) => setSelectedProduct(prod)}
        onClose={() => setPickerVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14, backgroundColor: '#F8FAFC' },
  permText: { fontSize: 15, color: '#334155', textAlign: 'center' },
  primaryBtn: { backgroundColor: '#0284C7', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  subTabs: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 3,
    gap: 4,
  },
  subTab: { flex: 1, paddingVertical: 7, borderRadius: 8, alignItems: 'center' },
  subTabActive: { backgroundColor: '#0284C7' },
  subTabText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  subTabTextActive: { color: '#FFFFFF' },
  netDot: { width: 10, height: 10, borderRadius: 5 },
  cameraWrap: { height: 250, backgroundColor: '#0F172A', position: 'relative', overflow: 'hidden' },
  vfTopBar: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modePillGroup: {
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderRadius: 999,
    padding: 3,
    gap: 4,
  },
  modePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  modePillActive: { backgroundColor: '#FFFFFF' },
  modePillText: { fontSize: 11, fontWeight: '700', color: '#E2E8F0' },
  modePillTextActive: { color: '#0F172A' },
  flashBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stampPositioner: { position: 'absolute', left: 10, right: 10 },
  lockPrompt: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#F59E0B',
    alignItems: 'center',
  },
  lockPromptText: { color: '#FDE68A', fontSize: 12, fontWeight: '700' },
  controlsScroll: { flex: 1 },
  controlsContent: { padding: 12, gap: 10, paddingBottom: 22 },
  row2: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  choiceBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  choiceMuat: { borderColor: '#D97706', backgroundColor: '#FEF3C7' },
  choiceBongkar: { borderColor: '#0284C7', backgroundColor: '#E0F2FE' },
  choiceText: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: '#0F172A',
  },
  locChips: { flexDirection: 'row', gap: 4 },
  smallChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  smallChipActive: { borderColor: '#0284C7', backgroundColor: '#E0F2FE' },
  smallChipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  smallChipTextActive: { color: '#0369A1' },
  pickerBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#0284C7',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
  },
  pickerBtnText: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  pickerHint: { fontSize: 11, color: '#64748B' },
  sectionHint: { fontSize: 13, fontWeight: '700', color: '#334155' },
  truckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  truckRowSelected: { borderColor: '#0284C7', backgroundColor: '#F0F9FF' },
  truckTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  truckMeta: { fontSize: 12, color: '#64748B', marginTop: 2 },
  emptyCard: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    alignItems: 'center',
  },
  emptyText: { fontSize: 13, color: '#64748B', textAlign: 'center' },
  shutterBtn: {
    backgroundColor: '#0284C7',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 2,
  },
  shutterDisabled: { opacity: 0.45 },
  shutterText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});

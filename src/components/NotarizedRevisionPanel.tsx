import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { listJobNotarizedRevisions } from '../lib/api';
import { tr } from '../lib/i18n';
import { formatRevisedName, formatRevisionCode } from '../lib/journalCode';
import { formatClock } from '../lib/jobLogic';
import type {
  JobType,
  LangCode,
  NotarizedRevisionRow,
  Product,
  ReviseOvercamResult,
} from '../lib/types';

export type RevisionItemOption = {
  id: string;
  productId: string | null;
  productName: string;
  qty: number;
  unit: string;
  photoCode: string | null;
  revCount: number;
  revCode: string | null;
  origProductName?: string | null;
  origQty?: number | null;
  origPhotoCode?: string | null;
};

type Props = {
  jobId: string;
  jobType: JobType;
  journalCode?: string | null;
  customerName: string;
  containerNumber?: string | null;
  truckPlate?: string | null;
  note?: string | null;
  items: RevisionItemOption[];
  products: Product[];
  canRevise: boolean;
  online: boolean;
  lang: LangCode;
  onSubmitRevision: (input: {
    itemId?: string | null;
    reason: string;
    newCustomerName?: string | null;
    newContainerNumber?: string | null;
    newTruckPlate?: string | null;
    newNote?: string | null;
    newProductId?: string | null;
    newQty?: number | null;
  }) => Promise<{
    result: ReviseOvercamResult;
    driveSkipped?: boolean;
    driveError?: string | null;
    driveWebViewLink?: string | null;
  }>;
};

export function NotarizedRevisionPanel(props: Props) {
  const L = tr(props.lang);
  const [auditRows, setAuditRows] = useState<NotarizedRevisionRow[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [targetItemId, setTargetItemId] = useState<string>('__header__');

  const selectedItem = useMemo(
    () => (targetItemId === '__header__' ? null : props.items.find((x) => x.id === targetItemId) ?? null),
    [props.items, targetItemId],
  );

  const [customerDraft, setCustomerDraft] = useState(props.customerName);
  const [containerDraft, setContainerDraft] = useState(props.containerNumber ?? '');
  const [plateDraft, setPlateDraft] = useState(props.truckPlate ?? '');
  const [noteDraft, setNoteDraft] = useState(props.note ?? '');
  const [productSearch, setProductSearch] = useState('');
  const [pickedProduct, setPickedProduct] = useState<Product | null>(null);
  const [qtyDraft, setQtyDraft] = useState('');
  const [reasonDraft, setReasonDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const loadAudit = useCallback(async () => {
    if (!props.online || !props.jobId) return;
    setLoadingAudit(true);
    try {
      const list = await listJobNotarizedRevisions(props.jobId);
      setAuditRows(list);
    } catch {
      // keep silent when offline or loading
    } finally {
      setLoadingAudit(false);
    }
  }, [props.jobId, props.online]);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  const openComposer = (initialTargetId = '__header__') => {
    const it = initialTargetId !== '__header__' ? props.items.find((x) => x.id === initialTargetId) : null;
    setTargetItemId(initialTargetId);
    setCustomerDraft(props.customerName);
    setContainerDraft(props.containerNumber ?? '');
    setPlateDraft(props.truckPlate ?? '');
    setNoteDraft(props.note ?? '');
    setPickedProduct(it?.productId ? props.products.find((p) => p.id === it.productId) ?? null : null);
    setProductSearch('');
    setQtyDraft(it ? String(it.qty) : '');
    setReasonDraft('');
    setBanner(null);
    setComposerOpen(true);
  };

  const selectTarget = (nextId: string) => {
    setTargetItemId(nextId);
    const it = nextId !== '__header__' ? props.items.find((x) => x.id === nextId) : null;
    setPickedProduct(it?.productId ? props.products.find((p) => p.id === it.productId) ?? null : null);
    setQtyDraft(it ? String(it.qty) : '');
    setProductSearch('');
  };

  const matchingProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const active = props.products.filter((p) => p.is_active);
    if (!q) return active.slice(0, 8);
    const words = q.split(/\s+/).filter(Boolean);
    return active
      .filter((p) => {
        const hay = `${p.name} ${p.barcode}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .slice(0, 12);
  }, [props.products, productSearch]);

  const previewNextRevNo = selectedItem
    ? selectedItem.revCount + 1
    : auditRows.filter((r) => r.entity_type === 'overcam_job').length + 1;
  const previewBaseCode = selectedItem
    ? selectedItem.origPhotoCode || selectedItem.photoCode || props.journalCode || 'DJ'
    : props.journalCode || 'DJ';
  const previewRevCode = formatRevisionCode(previewBaseCode, previewNextRevNo);
  const previewRevName = selectedItem
    ? formatRevisedName(pickedProduct?.name || selectedItem.productName, previewNextRevNo)
    : formatRevisedName(customerDraft || props.customerName, previewNextRevNo);

  const onSaveRevision = async () => {
    if (reasonDraft.trim().length < 3) {
      Alert.alert(L.revReasonLabel, L.revReasonPlaceholder);
      return;
    }
    let parsedQty: number | null = null;
    if (selectedItem) {
      const n = Number(qtyDraft);
      if (!Number.isFinite(n) || n <= 0) {
        Alert.alert(L.qtyLabel, 'Enter a valid quantity > 0.');
        return;
      }
      parsedQty = n;
    }

    setSubmitting(true);
    setBanner(null);
    try {
      const out = await props.onSubmitRevision({
        itemId: selectedItem ? selectedItem.id : null,
        reason: reasonDraft.trim(),
        newCustomerName: customerDraft.trim() || props.customerName,
        newContainerNumber: containerDraft.trim() || null,
        newTruckPlate: plateDraft.trim() || null,
        newNote: noteDraft.trim() || null,
        newProductId: selectedItem ? (pickedProduct?.id ?? selectedItem.productId) : null,
        newQty: parsedQty,
      });
      await loadAudit();
      setComposerOpen(false);
      if (out.driveError) {
        setBanner({
          kind: 'warn',
          text: `${L.revSuccessMsg} (${out.result.rev_code}) · Drive note: ${out.driveError}`,
        });
      } else if (out.driveSkipped) {
        setBanner({
          kind: 'warn',
          text: `${L.revSuccessMsg} (${out.result.rev_code}) · Drive not connected yet.`,
        });
      } else {
        setBanner({
          kind: 'ok',
          text: `${L.revSuccessMsg} ${out.result.rev_code} · ${out.result.revised_item_name}`,
        });
      }
    } catch (e) {
      setBanner({ kind: 'err', text: (e as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Action button for Owner / Oversee */}
      {props.canRevise ? (
        <View style={styles.card}>
          <Text style={styles.title}>{L.reviseLockedBtn}</Text>
          <Text style={styles.sub}>{L.revOwnerOverseeOnly}</Text>
          {!composerOpen ? (
            <Pressable
              style={[styles.btnAmber, !props.online && styles.btnDisabled]}
              disabled={!props.online}
              onPress={() => openComposer(props.items[0]?.id ?? '__header__')}
            >
              <Text style={styles.btnAmberText}>
                {props.online ? `📝 ${L.reviseLockedBtn}` : `📡 ${L.reviseLockedBtn} (Online Required)`}
              </Text>
            </Pressable>
          ) : (
            <View style={{ gap: 10, marginTop: 6 }}>
              <Text style={styles.label}>{L.revTargetLabel}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                <Pressable
                  onPress={() => selectTarget('__header__')}
                  style={[styles.chip, targetItemId === '__header__' && styles.chipActive]}
                >
                  <Text style={[styles.chipText, targetItemId === '__header__' && styles.chipTextActive]}>
                    Truck Header
                  </Text>
                </Pressable>
                {props.items.map((it, idx) => (
                  <Pressable
                    key={it.id}
                    onPress={() => selectTarget(it.id)}
                    style={[styles.chip, targetItemId === it.id && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, targetItemId === it.id && styles.chipTextActive]} numberOfLines={1}>
                      #{idx + 1} {it.productName} ({it.qty} {it.unit})
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <View style={styles.previewBox}>
                <Text style={styles.previewTitle}>Notarized Result Preview</Text>
                <Text style={styles.previewCode}>{previewRevCode}</Text>
                <Text style={styles.previewName}>{previewRevName}</Text>
              </View>

              <Text style={styles.label}>{L.customerLabel}</Text>
              <TextInput style={styles.input} value={customerDraft} onChangeText={setCustomerDraft} />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>{L.containerLabel}</Text>
                  <TextInput
                    style={styles.input}
                    value={containerDraft}
                    onChangeText={setContainerDraft}
                    autoCapitalize="characters"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>{L.plateLabel}</Text>
                  <TextInput style={styles.input} value={plateDraft} onChangeText={setPlateDraft} />
                </View>
              </View>

              {selectedItem && (
                <>
                  <Text style={styles.label}>
                    {L.stampItem} ({selectedItem.origProductName ?? selectedItem.productName})
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={productSearch}
                    onChangeText={setProductSearch}
                    placeholder="Filter catalog item if wrong item was picked..."
                    placeholderTextColor="#64748B"
                  />
                  {!!productSearch.trim() && (
                    <View style={styles.pickerList}>
                      {matchingProducts.map((p) => (
                        <Pressable
                          key={p.id}
                          onPress={() => {
                            setPickedProduct(p);
                            setProductSearch('');
                          }}
                          style={[styles.pickerRow, pickedProduct?.id === p.id && styles.pickerRowActive]}
                        >
                          <Text style={styles.pickerRowTitle}>{p.name}</Text>
                          <Text style={styles.pickerRowSub}>
                            {p.barcode} · {p.unit}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                  {pickedProduct && (
                    <Text style={styles.selectedProd}>Selected: {pickedProduct.name} ({pickedProduct.unit})</Text>
                  )}

                  <Text style={styles.label}>
                    {L.qtyLabel} ({pickedProduct?.unit || selectedItem.unit} · Orig: {selectedItem.origQty ?? selectedItem.qty})
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={qtyDraft}
                    onChangeText={setQtyDraft}
                    keyboardType="decimal-pad"
                  />
                </>
              )}

              <Text style={styles.label}>{L.noteLabel}</Text>
              <TextInput style={styles.input} value={noteDraft} onChangeText={setNoteDraft} />

              <Text style={[styles.label, { color: '#FCD34D' }]}>{L.revReasonLabel} *</Text>
              <TextInput
                style={[styles.input, { borderColor: '#F59E0B' }]}
                value={reasonDraft}
                onChangeText={setReasonDraft}
                placeholder={L.revReasonPlaceholder}
                placeholderTextColor="#64748B"
              />

              <Text style={styles.hint}>{L.revStockDeltaHint}</Text>

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable
                  style={[styles.btnOutline, { flex: 1 }]}
                  disabled={submitting}
                  onPress={() => setComposerOpen(false)}
                >
                  <Text style={styles.btnOutlineText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[styles.btnAmber, { flex: 2 }, submitting && styles.btnDisabled]}
                  disabled={submitting}
                  onPress={onSaveRevision}
                >
                  <Text style={styles.btnAmberText}>
                    {submitting ? 'Notarizing...' : `✓ ${L.revSubmitBtn}`}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      ) : (
        <Text style={styles.readOnlyNote}>🔒 {L.revOwnerOverseeOnly}</Text>
      )}

      {banner && (
        <View
          style={[
            styles.banner,
            banner.kind === 'err' ? styles.bannerErr : banner.kind === 'warn' ? styles.bannerWarn : styles.bannerOk,
          ]}
        >
          <Text style={styles.bannerText}>{banner.text}</Text>
        </View>
      )}

      {/* Notarized Audit Trail */}
      {(loadingAudit || auditRows.length > 0) && (
        <View style={styles.card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.title}>📜 {L.revHistoryTitle}</Text>
            {loadingAudit && <ActivityIndicator size="small" color="#F59E0B" />}
          </View>
          {auditRows.map((r) => (
            <View key={r.id} style={styles.auditRow}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <View style={styles.revPill}>
                  <Text style={styles.revPillText}>REV{r.rev_number}</Text>
                </View>
                {!!r.rev_code && <Text style={styles.revCodeText}>{r.rev_code}</Text>}
                {r.is_web && (
                  <View style={styles.webPill}>
                    <Text style={styles.webPillText}>WEB</Text>
                  </View>
                )}
              </View>
              {!!r.rev_name && <Text style={styles.auditName}>{r.rev_name}</Text>}
              {!!r.reason && <Text style={styles.auditReason}>Reason: {r.reason}</Text>}
              <Text style={styles.auditMeta}>
                {r.actor_name} · {formatClock(r.created_at)}
                {r.delta_qty != null && r.delta_qty !== 0
                  ? ` · Delta: ${r.delta_qty > 0 ? `+${r.delta_qty}` : r.delta_qty}`
                  : ''}
                {` · Hash: ${r.sha256_hash.slice(0, 12)}…`}
              </Text>
              {!!r.drive_web_view_link && (
                <Pressable onPress={() => Linking.openURL(r.drive_web_view_link!)}>
                  <Text style={styles.link}>☁️ Open Drive REV Copy</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10, marginTop: 6 },
  card: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  title: { color: '#FCD34D', fontWeight: '800', fontSize: 13 },
  sub: { color: '#94A3B8', fontSize: 11 },
  readOnlyNote: { color: '#94A3B8', fontSize: 11, textAlign: 'center' },
  label: { color: '#CBD5E1', fontSize: 11, fontWeight: '700' },
  input: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: '#F8FAFC',
    fontSize: 13,
  },
  chip: {
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: 210,
  },
  chipActive: { borderColor: '#F59E0B', backgroundColor: '#F59E0B' },
  chipText: { color: '#CBD5E1', fontSize: 11, fontWeight: '700' },
  chipTextActive: { color: '#0F172A' },
  previewBox: {
    backgroundColor: '#1E293B',
    borderRadius: 8,
    borderLeftWidth: 4,
    borderLeftColor: '#F59E0B',
    padding: 8,
    gap: 2,
  },
  previewTitle: { color: '#94A3B8', fontSize: 10, fontWeight: '700' },
  previewCode: { color: '#FCD34D', fontSize: 12, fontWeight: '900' },
  previewName: { color: '#F8FAFC', fontSize: 12, fontWeight: '700' },
  pickerList: {
    backgroundColor: '#1E293B',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    maxHeight: 160,
  },
  pickerRow: { padding: 8, borderBottomWidth: 1, borderBottomColor: '#334155' },
  pickerRowActive: { backgroundColor: '#1D4ED8' },
  pickerRowTitle: { color: '#F8FAFC', fontWeight: '700', fontSize: 12 },
  pickerRowSub: { color: '#94A3B8', fontSize: 10 },
  selectedProd: { color: '#38BDF8', fontSize: 11, fontWeight: '700' },
  hint: { color: '#94A3B8', fontSize: 11 },
  btnAmber: {
    backgroundColor: '#F59E0B',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  btnAmberText: { color: '#0F172A', fontWeight: '900', fontSize: 13 },
  btnOutline: {
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  btnOutlineText: { color: '#CBD5E1', fontWeight: '700', fontSize: 12 },
  btnDisabled: { opacity: 0.45 },
  banner: { borderRadius: 8, padding: 10, borderWidth: 1 },
  bannerOk: { backgroundColor: '#064E3B', borderColor: '#10B981' },
  bannerWarn: { backgroundColor: '#78350F', borderColor: '#F59E0B' },
  bannerErr: { backgroundColor: '#7F1D1D', borderColor: '#EF4444' },
  bannerText: { color: '#F8FAFC', fontSize: 12, fontWeight: '600' },
  auditRow: {
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingTop: 8,
    gap: 3,
  },
  revPill: { backgroundColor: '#F59E0B', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 },
  revPillText: { color: '#0F172A', fontWeight: '900', fontSize: 10 },
  revCodeText: { color: '#38BDF8', fontWeight: '800', fontSize: 11 },
  webPill: { backgroundColor: '#1E40AF', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  webPillText: { color: '#DBEAFE', fontWeight: '800', fontSize: 10 },
  auditName: { color: '#F8FAFC', fontWeight: '700', fontSize: 12 },
  auditReason: { color: '#E2E8F0', fontSize: 11 },
  auditMeta: { color: '#94A3B8', fontSize: 10 },
  link: { color: '#38BDF8', fontSize: 11, fontWeight: '700', marginTop: 2 },
});

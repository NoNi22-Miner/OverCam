import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { listStockShortages, resolveStockShortage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { tr } from '../../lib/i18n';
import { formatQty, formatStampDate } from '../../lib/jobLogic';
import type { StockShortageRow } from '../../lib/types';

export default function MissingQtyScreen() {
  const { prefs, online, profile } = useAuth();
  const L = tr(prefs.uiLang);
  const canMarkCounted = profile?.role === 'owner' || profile?.role === 'oversee';
  const [rows, setRows] = useState<StockShortageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await listStockShortages();
      setRows(data);
    } catch {
      // Keep last loaded list if offline
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (online) load();
    else setLoading(false);
  }, [online, load]);

  async function onResolve(row: StockShortageRow, mode: 'deduct_remaining' | 'mark_counted') {
    setBusyId(row.id);
    try {
      await resolveStockShortage(
        row.id,
        mode,
        mode === 'deduct_remaining' ? 'Deducted after recording missing IN' : 'Verified via stock count',
      );
      await load();
    } catch (err) {
      Alert.alert('Cannot Resolve Yet', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>⚠️ {L.missingHeader}</Text>
        <Text style={styles.headerSub}>{L.missingSub}</Text>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0284C7" />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
            />
          }
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>{L.noShortages}</Text>
            </View>
          }
          renderItem={({ item }) => {
            const isOpen = item.status === 'open';
            const busy = busyId === item.id;
            return (
              <View style={[styles.card, isOpen ? styles.cardOpen : styles.cardDone]}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.statusBadge, { color: isOpen ? '#DC2626' : '#15803D' }]}>
                    {isOpen ? `⚠️ ${L.shortageOpen}` : `✅ ${L.shortageResolved}`} · {item.location_code}
                    {item.to_location_code ? `→${item.to_location_code}` : ''}
                  </Text>
                  <Text style={styles.refText}>{item.job_ref}</Text>
                </View>

                <Text style={styles.prodName}>
                  {item.product_name}
                  {item.grade_name ? ` (Grade ${item.grade_name})` : ''}
                </Text>

                <Text style={styles.meta}>
                  {item.customer_name}
                  {item.truck_plate ? ` (${item.truck_plate})` : ''} · {formatStampDate(item.scanned_at)}
                </Text>

                <Text style={styles.qtySummary}>
                  Req {formatQty(item.requested_qty)}, Deducted {formatQty(item.deducted_qty)} →{' '}
                  <Text style={styles.missingQty}>
                    Missing {formatQty(item.missing_qty)} {item.unit}
                  </Text>
                </Text>

                {isOpen ? (
                  <View style={{ gap: 6, marginTop: 4 }}>
                    <View style={styles.actions}>
                      <Pressable
                        disabled={busy || !online}
                        onPress={() => onResolve(item, 'deduct_remaining')}
                        style={[styles.primaryBtn, (busy || !online) && { opacity: 0.5 }]}
                      >
                        <Text style={styles.primaryBtnText}>{busy ? '...' : L.resolveDeductBtn}</Text>
                      </Pressable>
                      {canMarkCounted && (
                        <Pressable
                          disabled={busy || !online}
                          onPress={() => onResolve(item, 'mark_counted')}
                          style={[styles.outlineBtn, (busy || !online) && { opacity: 0.5 }]}
                        >
                          <Text style={styles.outlineBtnText}>{L.resolveCountedBtn}</Text>
                        </Pressable>
                      )}
                    </View>
                    {!canMarkCounted && <Text style={styles.meta}>{L.resolveCountedSupervisorOnly}</Text>}
                  </View>
                ) : (
                  <Text style={styles.resolvedNote}>
                    Resolved by {item.resolved_by_name ?? 'Staff'}
                    {item.resolution_note ? ` · ${item.resolution_note}` : ''}
                  </Text>
                )}
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 4,
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  headerSub: { fontSize: 12, color: '#64748B', lineHeight: 17 },
  listContent: { padding: 14, gap: 10, paddingBottom: 32 },
  card: {
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    gap: 6,
  },
  cardOpen: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' },
  cardDone: { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', opacity: 0.85 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statusBadge: { fontSize: 12, fontWeight: '800' },
  refText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  prodName: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  meta: { fontSize: 12, color: '#64748B' },
  qtySummary: { fontSize: 13, color: '#334155', fontWeight: '600' },
  missingQty: { color: '#DC2626', fontWeight: '900' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  primaryBtn: {
    flex: 1,
    backgroundColor: '#0284C7',
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  outlineBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  outlineBtnText: { color: '#334155', fontSize: 12, fontWeight: '700' },
  resolvedNote: { fontSize: 12, color: '#15803D', fontWeight: '600' },
  emptyCard: {
    padding: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    alignItems: 'center',
  },
  emptyText: { fontSize: 13, color: '#64748B', textAlign: 'center' },
});

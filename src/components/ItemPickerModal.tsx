import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { matchProducts } from '../lib/match';
import type { Product } from '../lib/types';

type Props = {
  visible: boolean;
  products: Product[];
  initialQuery?: string;
  onSelect: (product: Product) => void;
  onClose: () => void;
};

export function ItemPickerModal({ visible, products, initialQuery = '', onSelect, onClose }: Props) {
  const [query, setQuery] = useState(initialQuery);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return products.slice(0, 60);
    const matches = matchProducts([q], products, 40);
    if (matches.length > 0) return matches.map((m) => m.product);
    const low = q.toLowerCase();
    return products
      .filter((p) => p.name.toLowerCase().includes(low) || p.barcode.toLowerCase().includes(low))
      .slice(0, 40);
  }, [query, products]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>Select Single Item</Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        </View>

        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search item name, size, or barcode..."
          placeholderTextColor="#64748B"
          autoFocus
          style={styles.search}
        />

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 24 }}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                onSelect(item);
                setQuery('');
                onClose();
              }}
              style={styles.row}
            >
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.meta}>
                {item.barcode} · {item.unit}
              </Text>
            </Pressable>
          )}
          ListEmptyComponent={
            <Text style={styles.empty}>No matching products found in cached catalog.</Text>
          }
        />
      </SafeAreaView>
    </Modal>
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
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  title: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  closeBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  closeText: { fontSize: 18, color: '#475569', fontWeight: '700' },
  search: {
    margin: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    color: '#0F172A',
    fontSize: 15,
  },
  row: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  name: { fontSize: 14, fontWeight: '600', color: '#0F172A' },
  meta: { fontSize: 12, color: '#64748B', marginTop: 2 },
  empty: { textAlign: 'center', color: '#64748B', marginTop: 40, fontSize: 14 },
});

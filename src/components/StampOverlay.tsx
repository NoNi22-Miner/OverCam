import { Image, StyleSheet, Text, View } from 'react-native';
import { tr } from '../lib/i18n';
import { formatClock, formatQty, formatStampDate } from '../lib/jobLogic';
import type { JobItemAction, JobType, LangCode, StampConfig } from '../lib/types';

export type StampOverlayProps = {
  ptName: string;
  logoBase64?: string | null;
  stampLang: LangCode;
  stampConfig: StampConfig;
  kind: 'start' | 'item' | 'finish';
  jobType: JobType;
  itemAction?: JobItemAction;
  customerName: string;
  containerNumber?: string;
  truckPlate?: string;
  locationCode: string;
  toLocationCode?: string | null;
  capturedAt: string;
  actorName: string;
  jobRef: string;
  photoCode?: string | null;
  note?: string;
  itemName?: string;
  gradeName?: string;
  qty?: number;
  unit?: string;
  revNo?: number | null;
  compact?: boolean;
};

export function StampOverlay(props: StampOverlayProps) {
  const L = tr(props.stampLang);
  const cfg = props.stampConfig;
  const isMuat = props.jobType === 'MUAT';

  let badgeLabel = '';
  let badgeBg = '#D97706';
  let badgeColor = '#0F172A';

  if (props.kind === 'start') {
    badgeLabel = (isMuat ? L.beginMuat : L.beginBongkar).toUpperCase();
    badgeBg = isMuat ? '#F59E0B' : '#0284C7';
    badgeColor = isMuat ? '#0F172A' : '#FFFFFF';
  } else if (props.kind === 'finish') {
    badgeLabel = (isMuat ? L.finishMuat : L.finishBongkar).toUpperCase();
    badgeBg = '#10B981';
    badgeColor = '#FFFFFF';
  } else if (props.itemAction === 'IN') {
    badgeLabel = L.actIN;
    badgeBg = '#059669';
    badgeColor = '#FFFFFF';
  } else if (props.itemAction === 'TRANSFER') {
    badgeLabel = `${L.actTRANSFER} ${props.locationCode}→${props.toLocationCode || ''}`;
    badgeBg = '#2563EB';
    badgeColor = '#FFFFFF';
  } else {
    badgeLabel = L.actOUT;
    badgeBg = '#E11D48';
    badgeColor = '#FFFFFF';
  }

  const timeStr = formatClock(props.capturedAt);
  const dateStr = formatStampDate(props.capturedAt);
  const containerSuffix = props.containerNumber?.trim() ? ` [${props.containerNumber.trim()}]` : '';
  const plateSuffix = props.truckPlate?.trim() ? ` (${props.truckPlate.trim()})` : '';
  const rightMeta = [
    cfg.show_staff ? props.actorName : '',
    props.photoCode ? props.photoCode : cfg.show_ref ? props.jobRef : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={[styles.card, props.compact && styles.cardCompact]}>
      {/* Top Row: Logo + Adjustable PT Name + Action Badge */}
      <View style={styles.headerRow}>
        <View style={styles.brandGroup}>
          {cfg.show_logo &&
            (props.logoBase64 ? (
              <Image
                source={{ uri: props.logoBase64.startsWith('data:') ? props.logoBase64 : `data:image/png;base64,${props.logoBase64}` }}
                style={styles.logoImg}
              />
            ) : (
              <View style={styles.logoFallback}>
                <Text style={styles.logoFallbackText}>OC</Text>
              </View>
            ))}
          <View style={{ flexShrink: 1 }}>
            <Text style={styles.ptName} numberOfLines={1}>
              {props.ptName}
            </Text>
            {!!cfg.subtitle.trim() && (
              <Text style={styles.subtitle} numberOfLines={1}>
                {cfg.subtitle.trim()}
              </Text>
            )}
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {!!props.revNo && props.revNo > 0 && (
            <View style={[styles.badge, { backgroundColor: '#F59E0B' }]}>
              <Text style={[styles.badgeText, { color: '#0F172A' }]}>REV{props.revNo}</Text>
            </View>
          )}
          <View style={[styles.badge, { backgroundColor: badgeBg }]}>
            <Text style={[styles.badgeText, { color: badgeColor }]}>{badgeLabel}</Text>
          </View>
        </View>
      </View>

      {/* Body: Customer Name + Time Written Beside It + Optional Item Details */}
      <View style={styles.body}>
        <View style={styles.customerRow}>
          <Text style={styles.customerText} numberOfLines={1}>
            <Text style={styles.labelMuted}>{L.stampCustomer}: </Text>
            <Text style={styles.boldWhite}>
              {props.customerName}
              {containerSuffix}
              {plateSuffix}
            </Text>
          </Text>
          <Text style={styles.timeHighlight}>{timeStr}</Text>
        </View>

        {props.kind === 'item' && !!props.itemName && (
          <>
            <Text style={styles.itemLine} numberOfLines={props.compact ? 1 : 2}>
              <Text style={styles.labelMuted}>{L.stampItem}: </Text>
              {props.itemName}
            </Text>
            <Text style={styles.qtyLine}>
              {L.stampGrade}: {props.gradeName || L.standardGrade}   |   {L.stampQty}:{' '}
              {props.qty != null ? `${formatQty(props.qty)} ${props.unit || ''}` : ''}
            </Text>
          </>
        )}

        {!props.compact && cfg.show_note && !!props.note?.trim() && (
          <Text style={styles.noteLine} numberOfLines={1}>
            <Text style={styles.labelMuted}>{L.stampNote}: </Text>
            {props.note.trim()}
          </Text>
        )}
      </View>

      {/* Footer: Date · Location · Staff · Unbroken Photo Code */}
      <View style={styles.footerRow}>
        <Text style={styles.footerText} numberOfLines={1}>
          {dateStr} · {timeStr}
          {cfg.show_location ? ` · ${props.locationCode}` : ''}
        </Text>
        <Text style={[styles.footerText, { flexShrink: 1 }]} numberOfLines={1}>
          {rightMeta}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(15, 23, 42, 0.86)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 5,
  },
  cardCompact: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    gap: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  logoImg: {
    width: 24,
    height: 24,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
  },
  logoFallback: {
    width: 24,
    height: 24,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoFallbackText: {
    color: '#0F172A',
    fontSize: 11,
    fontWeight: '800',
  },
  ptName: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  subtitle: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 10,
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  body: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.18)',
    paddingTop: 4,
    gap: 2,
  },
  customerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  customerText: {
    color: '#FFFFFF',
    fontSize: 12,
    flex: 1,
  },
  boldWhite: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  labelMuted: {
    color: 'rgba(255,255,255,0.7)',
  },
  timeHighlight: {
    color: '#FCD34D',
    fontSize: 12,
    fontWeight: '800',
  },
  itemLine: {
    color: '#F8FAFC',
    fontSize: 11,
    fontWeight: '600',
  },
  qtyLine: {
    color: '#7DD3FC',
    fontSize: 12,
    fontWeight: '800',
  },
  noteLine: {
    color: '#E2E8F0',
    fontSize: 11,
  },
  footerRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.14)',
    paddingTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerText: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 10,
    fontWeight: '600',
  },
});

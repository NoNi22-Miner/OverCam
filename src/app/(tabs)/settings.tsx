import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StampOverlay } from '../../components/StampOverlay';
import { connectOwnerDrive, disconnectOwnerDrive } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import {
  listCameraDevices,
  loadCameraDeviceKey,
  releaseCameraDevice,
  releaseOwnerCameraDevice,
  revokeCameraDevice,
  type CameraDeviceRow,
} from '../../lib/device';
import { tr } from '../../lib/i18n';
import type { LangCode, SocialTarget, StampConfig } from '../../lib/types';

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_DISCOVERY = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
};

const SOCIAL_OPTIONS: { key: SocialTarget; label: string }[] = [
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'whatsapp_business', label: 'WA Business' },
  { key: 'telegram', label: 'Telegram' },
  { key: 'share_sheet', label: 'Share Sheet' },
];

const LANG_OPTIONS: { key: LangCode; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'id', label: 'Indonesia' },
  { key: 'ms', label: 'Melayu' },
];

export default function SettingsScreen() {
  const {
    profile,
    brand,
    stampLang,
    stampConfig,
    effectivePtName,
    driveStatus,
    prefs,
    updatePrefs,
    saveTeamTimemark,
    refreshDriveStatus,
    refreshCatalog,
    signOut,
  } = useAuth();

  const L = tr(prefs.uiLang);
  const isOwner = profile?.role === 'owner';

  const [draftStampLang, setDraftStampLang] = useState<LangCode>(stampLang);
  const [draftConfig, setDraftConfig] = useState<StampConfig>(stampConfig);
  const [savingStamp, setSavingStamp] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [camDevices, setCamDevices] = useState<CameraDeviceRow[]>([]);
  const [myCamKey, setMyCamKey] = useState('');
  const [releasingUserId, setReleasingUserId] = useState<string | null>(null);

  useEffect(() => {
    setDraftStampLang(stampLang);
    setDraftConfig(stampConfig);
  }, [stampLang, stampConfig]);

  useEffect(() => {
    loadCameraDeviceKey().then(setMyCamKey).catch(() => {});
    if (isOwner) {
      listCameraDevices().then(setCamDevices).catch(() => {});
    }
  }, [isOwner]);

  const redirectUri = AuthSession.makeRedirectUri({ scheme: 'overcam', path: 'gdrive-callback' });

  async function onConnectOwnerDrive() {
    if (!isOwner) return;
    if (!driveStatus.client_id) {
      Alert.alert(
        'Google OAuth Not Configured Yet',
        'Deploy the gdrive-auth Edge Function and set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET & GDRIVE_TOKEN_KEY secrets in Supabase first (see docs/OVERCAM_DRIVE_SETUP.md).',
      );
      return;
    }
    setDriveBusy(true);
    try {
      const request = new AuthSession.AuthRequest({
        clientId: driveStatus.client_id,
        scopes: [
          'https://www.googleapis.com/auth/drive.file',
          'https://www.googleapis.com/auth/userinfo.email',
        ],
        redirectUri,
        usePKCE: true,
        extraParams: { access_type: 'offline', prompt: 'consent' },
      });
      const result = await request.promptAsync(GOOGLE_DISCOVERY);
      if (result.type === 'success' && result.params.code) {
        await connectOwnerDrive({
          code: result.params.code,
          redirectUri,
          codeVerifier: request.codeVerifier,
        });
        await refreshDriveStatus();
        Alert.alert('Google Drive Connected', 'All finished OverCam jobs will now back up to your Google Drive.');
      }
    } catch (err) {
      Alert.alert('Drive Connect Failed', err instanceof Error ? err.message : String(err));
    } finally {
      setDriveBusy(false);
    }
  }

  async function onDisconnectOwnerDrive() {
    if (!isOwner) return;
    setDriveBusy(true);
    try {
      await disconnectOwnerDrive();
      await refreshDriveStatus();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : String(err));
    } finally {
      setDriveBusy(false);
    }
  }

  async function onSaveTeamTimemark() {
    if (!isOwner) return;
    setSavingStamp(true);
    try {
      await saveTeamTimemark(draftStampLang, draftConfig);
      Alert.alert('Saved', 'Team Timemark & Stamp Language updated for all staff phones.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : String(err));
    } finally {
      setSavingStamp(false);
    }
  }

  async function onReleaseOwnSlot() {
    Alert.alert('Unbind Owner OverCam Slot?', 'You can bind another phone after signing out.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Release & Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            await releaseOwnerCameraDevice();
            await signOut();
          } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : String(err));
          }
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>⚙️ {L.tabSettings}</Text>
        <Pressable onPress={refreshCatalog} style={styles.refreshBtn}>
          <Text style={styles.refreshText}>↻ Sync</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* 1. Companion Device Slot */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>📱 {L.deviceSlotSection}</Text>
            <Text style={styles.okPill}>
              {Platform.OS === 'web' ? 'Web Session' : 'Active'}
            </Text>
          </View>
          <Text style={styles.meta}>
            {profile?.display_name} ({profile?.role?.toUpperCase()}) · {brand?.team_name ?? 'Stock Oversee'}
          </Text>
          {Platform.OS === 'web' && (
            <Text style={{ fontSize: 12, color: '#0369A1', fontWeight: '600' }}>
              Web / PC session does not use a bound phone slot · Stock sync notes auto-tag &quot;Updated with WEB&quot;.
            </Text>
          )}
          <View style={styles.row2}>
            {isOwner && Platform.OS !== 'web' && (
              <Pressable onPress={onReleaseOwnSlot} style={styles.outlineBtn}>
                <Text style={styles.outlineBtnText}>Release My Slot</Text>
              </Pressable>
            )}
            <Pressable onPress={signOut} style={[styles.outlineBtn, { borderColor: '#FCA5A5' }]}>
              <Text style={[styles.outlineBtnText, { color: '#DC2626' }]}>{L.signOut}</Text>
            </Pressable>
          </View>

          {isOwner && camDevices.length > 0 && (
            <View style={{ borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 10, gap: 8 }}>
              <Text style={styles.fieldLabel}>Team OverCam Slots ({camDevices.length})</Text>
              {camDevices.map((d) => {
                const name = d.profiles?.display_name || d.profiles?.user_code || 'Member';
                const role = d.profiles?.role?.toUpperCase() || '';
                const isWeb = d.os_name?.toLowerCase() === 'web';
                const isMine = !!myCamKey && d.device_key === myCamKey;
                const isBound =
                  !isWeb &&
                  d.profiles?.bound_camera_device_key != null &&
                  d.profiles.bound_camera_device_key === d.device_key;
                return (
                  <View
                    key={d.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      paddingVertical: 6,
                      paddingHorizontal: 10,
                      borderRadius: 9,
                      backgroundColor: '#F8FAFC',
                      borderWidth: 1,
                      borderColor: '#E2E8F0',
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A' }}>
                        {name} {role ? `· ${role}` : ''} {isMine ? (isWeb ? '(This Browser)' : '(This Phone)') : ''}
                      </Text>
                      <Text style={styles.meta}>
                        {[d.model, d.os_name, d.os_version].filter(Boolean).join(' ')}
                        {isWeb ? ' · Web (no phone slot)' : isBound ? ' · Bound' : ''}
                      </Text>
                    </View>
                    {!isMine && (isBound || isWeb) && (
                      <Pressable
                        disabled={releasingUserId === d.id || releasingUserId === d.user_id}
                        onPress={() => {
                          Alert.alert(
                            isWeb ? 'Sign out Web session?' : 'Release OverCam Slot?',
                            isWeb
                              ? `${name} will need to sign in again in that browser.`
                              : `${name} can sign in on a new OverCam phone after you release this slot.`,
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: isWeb ? 'Sign out' : 'Release',
                                style: 'destructive',
                                onPress: async () => {
                                  const key = isWeb ? d.id : d.user_id;
                                  setReleasingUserId(key);
                                  try {
                                    if (isWeb) await revokeCameraDevice(d.id);
                                    else await releaseCameraDevice(d.user_id);
                                    const updated = await listCameraDevices();
                                    setCamDevices(updated);
                                  } catch (err) {
                                    Alert.alert('Error', err instanceof Error ? err.message : String(err));
                                  } finally {
                                    setReleasingUserId(null);
                                  }
                                },
                              },
                            ],
                          );
                        }}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: '#FCA5A5',
                          backgroundColor: '#FEF2F2',
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#DC2626' }}>
                          {releasingUserId === d.id || releasingUserId === d.user_id
                            ? '...'
                            : isWeb
                              ? 'Sign out Web'
                              : 'Release'}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* 2. Default Social App & Reminder Timer */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>📤 {L.socialAppSection}</Text>
          <View style={styles.grid2}>
            {SOCIAL_OPTIONS.map((opt) => (
              <Pressable
                key={opt.key}
                onPress={() => updatePrefs({ socialTarget: opt.key })}
                style={[styles.chip, prefs.socialTarget === opt.key && styles.chipActive]}
              >
                <Text style={[styles.chipText, prefs.socialTarget === opt.key && styles.chipTextActive]}>
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={[styles.cardTitle, { marginTop: 8 }]}>⏱️ {L.defaultTimerSection}</Text>
          <View style={styles.row4}>
            {[15, 30, 45, 60].map((m) => (
              <Pressable
                key={m}
                onPress={() => updatePrefs({ defaultReminderMinutes: m })}
                style={[styles.chip, { flex: 1 }, prefs.defaultReminderMinutes === m && styles.chipActive]}
              >
                <Text
                  style={[
                    styles.chipText,
                    prefs.defaultReminderMinutes === m && styles.chipTextActive,
                  ]}
                >
                  {m}m
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={[styles.rowBetween, { marginTop: 6 }]}>
            <Text style={styles.switchLabel}>Auto-save stamped photos to Gallery</Text>
            <Switch
              value={prefs.saveToGallery}
              onValueChange={(v) => updatePrefs({ saveToGallery: v })}
            />
          </View>
        </View>

        {/* 3. Adjustable Timemark Settings (PT Name, Subtitle, Toggles, Position) */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>🏷️ {L.timemarkSection}</Text>

          <StampOverlay
            ptName={
              prefs.localPtOverride.trim() ||
              draftConfig.pt_name.trim() ||
              brand?.team_name ||
              effectivePtName
            }
            logoBase64={brand?.logo}
            stampLang={draftStampLang}
            stampConfig={draftConfig}
            kind="start"
            jobType="MUAT"
            customerName="PT Maju Jaya"
            truckPlate="B 9231 XY"
            locationCode="WRH"
            capturedAt={new Date().toISOString()}
            actorName={profile?.display_name ?? 'Staff'}
            jobRef="#MT-101"
            note="SJ-1042"
          />

          <Text style={styles.fieldLabel}>
            {isOwner ? L.ptNameLabel : `${L.ptNameLabel} (This Phone Override)`}
          </Text>
          <TextInput
            value={isOwner ? draftConfig.pt_name : prefs.localPtOverride}
            onChangeText={(v) =>
              isOwner
                ? setDraftConfig((c) => ({ ...c, pt_name: v }))
                : updatePrefs({ localPtOverride: v })
            }
            placeholder={brand?.team_name || L.ptNamePlaceholder}
            placeholderTextColor="#94A3B8"
            style={styles.input}
          />

          {isOwner && (
            <>
              <Text style={styles.fieldLabel}>{L.subtitleLabel}</Text>
              <TextInput
                value={draftConfig.subtitle}
                onChangeText={(v) => setDraftConfig((c) => ({ ...c, subtitle: v }))}
                placeholder={L.subtitlePlaceholder}
                placeholderTextColor="#94A3B8"
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>{L.stampPositionLabel}</Text>
              <View style={styles.row2}>
                {(
                  [
                    ['bottom', L.posBottom],
                    ['top', L.posTop],
                  ] as ['bottom' | 'top', string][]
                ).map(([pos, lbl]) => (
                  <Pressable
                    key={pos}
                    onPress={() => setDraftConfig((c) => ({ ...c, position: pos }))}
                    style={[styles.chip, { flex: 1 }, draftConfig.position === pos && styles.chipActive]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        draftConfig.position === pos && styles.chipTextActive,
                      ]}
                    >
                      {lbl}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {(
                [
                  ['show_logo', 'Show Company Logo'],
                  ['show_staff', 'Show Staff Name'],
                  ['show_location', 'Show Location Code'],
                  ['show_note', 'Show Note / DO'],
                  ['show_ref', 'Show Job Ref'],
                ] as [keyof StampConfig, string][]
              ).map(([field, label]) => (
                <View key={field} style={styles.rowBetween}>
                  <Text style={styles.switchLabel}>{label}</Text>
                  <Switch
                    value={Boolean(draftConfig[field])}
                    onValueChange={(v) => setDraftConfig((c) => ({ ...c, [field]: v }))}
                  />
                </View>
              ))}

              <Text style={styles.fieldLabel}>{L.stampLangSection}</Text>
              <View style={styles.row4}>
                {LANG_OPTIONS.map((opt) => (
                  <Pressable
                    key={opt.key}
                    onPress={() => setDraftStampLang(opt.key)}
                    style={[styles.chip, { flex: 1 }, draftStampLang === opt.key && styles.chipActive]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        draftStampLang === opt.key && styles.chipTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Pressable
                disabled={savingStamp}
                onPress={onSaveTeamTimemark}
                style={[styles.primaryBtn, savingStamp && { opacity: 0.6 }]}
              >
                <Text style={styles.primaryBtnText}>{savingStamp ? '...' : L.saveTimemarkBtn}</Text>
              </Pressable>
            </>
          )}
        </View>

        {/* 4. Owner Google Drive Backup */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>☁️ {L.driveSection}</Text>
            <Text
              style={[
                styles.okPill,
                !driveStatus.connected && { backgroundColor: '#F1F5F9', color: '#64748B' },
              ]}
            >
              {driveStatus.connected ? L.driveConnected : L.driveDisconnected}
            </Text>
          </View>
          <Text style={styles.meta}>
            {driveStatus.connected
              ? `Uploading job folders to ${driveStatus.owner_email} (/OverCam Reports/)`
              : isOwner
                ? 'Connect your Google Drive once so every staff phone backs up finished job photos automatically.'
                : L.driveOwnerOnly}
          </Text>
          {isOwner && (
            <Pressable
              disabled={driveBusy}
              onPress={driveStatus.connected ? onDisconnectOwnerDrive : onConnectOwnerDrive}
              style={[
                driveStatus.connected ? styles.outlineBtn : styles.primaryBtn,
                driveBusy && { opacity: 0.6 },
              ]}
            >
              <Text style={driveStatus.connected ? styles.outlineBtnText : styles.primaryBtnText}>
                {driveBusy
                  ? '...'
                  : driveStatus.connected
                    ? L.driveDisconnectBtn
                    : L.driveConnectBtn}
              </Text>
            </Pressable>
          )}
        </View>

        {/* 5. App UI Language (This Phone) */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>🌐 {L.uiLangSection}</Text>
          <View style={styles.row4}>
            {LANG_OPTIONS.map((opt) => (
              <Pressable
                key={opt.key}
                onPress={() => updatePrefs({ uiLang: opt.key })}
                style={[styles.chip, { flex: 1 }, prefs.uiLang === opt.key && styles.chipActive]}
              >
                <Text style={[styles.chipText, prefs.uiLang === opt.key && styles.chipTextActive]}>
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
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
  refreshBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#F1F5F9' },
  refreshText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  content: { padding: 14, gap: 12, paddingBottom: 36 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    gap: 10,
  },
  cardTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  meta: { fontSize: 12, color: '#64748B', lineHeight: 18 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  row2: { flexDirection: 'row', gap: 8 },
  row4: { flexDirection: 'row', gap: 6 },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  okPill: {
    fontSize: 11,
    fontWeight: '800',
    color: '#15803D',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    minWidth: '47%',
  },
  chipActive: { borderColor: '#0284C7', backgroundColor: '#E0F2FE' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#0369A1' },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#334155', marginTop: 2 },
  switchLabel: { fontSize: 13, color: '#334155', fontWeight: '600' },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: '#0F172A',
  },
  primaryBtn: {
    backgroundColor: '#0284C7',
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  outlineBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
  },
  outlineBtnText: { color: '#334155', fontSize: 13, fontWeight: '700' },
});

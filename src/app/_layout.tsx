import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../lib/auth';
import { tr } from '../lib/i18n';
import { JobsProvider } from '../lib/jobsStore';
import { installWebAlert } from '../lib/webAlert';

installWebAlert();

function RootGate() {
  const {
    ready,
    accountLoading,
    accountError,
    session,
    deviceGate,
    prefs,
    refreshCatalog,
    replaceOwnerCameraSlot,
    signOut,
  } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const [replacing, setReplacing] = useState(false);
  const L = tr(prefs.uiLang);

  useEffect(() => {
    if (!ready) return;
    const inLogin = segments[0] === 'login';
    if (!session && !inLogin) {
      router.replace('/login');
    } else if (session && deviceGate?.ok && inLogin) {
      router.replace('/(tabs)');
    }
  }, [ready, session, deviceGate, segments, router]);

  if (!ready || (session && accountLoading && !deviceGate)) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0284C7" />
      </View>
    );
  }

  if (session && accountError && !deviceGate) {
    return (
      <SafeAreaView style={styles.gateRoot}>
        <View style={styles.gateCard}>
          <Text style={styles.gateTitle}>OverCam Sign In</Text>
          <Text style={styles.gateBody}>{accountError}</Text>
          <Pressable onPress={refreshCatalog} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Retry</Text>
          </Pressable>
          <Pressable onPress={signOut} style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>{L.signOut}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (session && deviceGate && !deviceGate.ok) {
    const isReplace = deviceGate.code === 'replace_required';
    const message =
      deviceGate.code === 'replace_required'
        ? L.deviceReplaceBody
        : deviceGate.code === 'revoked'
          ? L.deviceRevoked
          : deviceGate.code === 'role_not_allowed'
            ? L.roleNotAllowed
            : L.deviceBoundOther;

    return (
      <SafeAreaView style={styles.gateRoot}>
        <View style={styles.gateCard}>
          <Text style={styles.gateTitle}>{isReplace ? L.deviceReplaceTitle : 'OverCam Access'}</Text>
          <Text style={styles.gateBody}>{message}</Text>
          {isReplace && (
            <Pressable
              disabled={replacing}
              onPress={async () => {
                setReplacing(true);
                try {
                  await replaceOwnerCameraSlot();
                } finally {
                  setReplacing(false);
                }
              }}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>{replacing ? '...' : L.deviceReplaceBtn}</Text>
            </Pressable>
          )}
          <Pressable onPress={signOut} style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>{L.signOut}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="job/[id]" options={{ presentation: 'modal' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <JobsProvider>
          <StatusBar style="dark" />
          <RootGate />
        </JobsProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FAFC' },
  gateRoot: { flex: 1, backgroundColor: '#F8FAFC', justifyContent: 'center', padding: 20 },
  gateCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  gateTitle: { fontSize: 19, fontWeight: '800', color: '#0F172A' },
  gateBody: { fontSize: 14, color: '#475569', lineHeight: 20 },
  primaryBtn: {
    backgroundColor: '#0284C7',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#334155', fontWeight: '600', fontSize: 14 },
});

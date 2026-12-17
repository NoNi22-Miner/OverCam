import { useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { resolveLogin } from '../lib/api';
import { useAuth } from '../lib/auth';
import { tr } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import type { LangCode } from '../lib/types';

export default function LoginScreen() {
  const { brand, prefs, updatePrefs } = useAuth();
  const L = tr(prefs.uiLang);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const ready = identifier.trim().length >= 3 && password.length >= 6;

  async function onSignIn() {
    if (!ready || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const email = await resolveLogin(identifier);
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        const friendly = /invalid login credentials|banned/i.test(error.message)
          ? 'Wrong login or password.'
          : error.message;
        setErrorMsg(friendly);
        Alert.alert('Sign in failed', friendly);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      Alert.alert('Sign in failed', msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.root}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.langRow}>
            {(
              [
                ['en', 'EN'],
                ['id', 'ID'],
                ['ms', 'MY'],
              ] as [LangCode, string][]
            ).map(([code, label]) => (
              <Pressable
                key={code}
                onPress={() => updatePrefs({ uiLang: code })}
                style={[styles.langChip, prefs.uiLang === code && styles.langChipActive]}
              >
                <Text style={[styles.langChipText, prefs.uiLang === code && styles.langChipTextActive]}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.brandBlock}>
            {brand?.logo ? (
              <Image
                source={{
                  uri: brand.logo.startsWith('data:') ? brand.logo : `data:image/png;base64,${brand.logo}`,
                }}
                style={styles.logoImg}
              />
            ) : (
              <View style={styles.logoBadge}>
                <Text style={styles.logoText}>OC</Text>
              </View>
            )}
            <Text style={styles.title}>{brand?.team_name ? `${brand.team_name} · OverCam` : L.loginTitle}</Text>
            <Text style={styles.subtitle}>{L.loginSub}</Text>
          </View>

          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>{L.loginIdentifier}</Text>
              <TextInput
                value={identifier}
                onChangeText={(v) => {
                  setIdentifier(v);
                  setErrorMsg(null);
                }}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                keyboardType="email-address"
                placeholder="STF-01 / username / owner@company.com"
                placeholderTextColor="#94A3B8"
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{L.loginPassword}</Text>
              <TextInput
                value={password}
                onChangeText={(v) => {
                  setPassword(v);
                  setErrorMsg(null);
                }}
                secureTextEntry
                autoComplete="password"
                placeholder="••••••••"
                placeholderTextColor="#94A3B8"
                onSubmitEditing={onSignIn}
                style={styles.input}
              />
            </View>

            {errorMsg ? (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: '#DC2626',
                  backgroundColor: '#FEF2F2',
                  borderRadius: 10,
                  padding: 10,
                }}
              >
                <Text style={{ color: '#DC2626', fontWeight: '700', fontSize: 13 }}>{errorMsg}</Text>
              </View>
            ) : null}

            <Pressable
              onPress={onSignIn}
              disabled={!ready || busy}
              style={[styles.btn, (!ready || busy) && styles.btnDisabled]}
            >
              <Text style={styles.btnText}>{busy ? '...' : L.signIn}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 20, maxWidth: 460, width: '100%', alignSelf: 'center' },
  langRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  langChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  langChipActive: { borderColor: '#0284C7', backgroundColor: '#E0F2FE' },
  langChipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  langChipTextActive: { color: '#0369A1' },
  brandBlock: { gap: 8 },
  logoBadge: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImg: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
  },
  logoText: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  title: { fontSize: 28, fontWeight: '800', color: '#0F172A' },
  subtitle: { fontSize: 14, color: '#475569', lineHeight: 20 },
  form: { gap: 14 },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '700', color: '#334155' },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#0F172A',
  },
  btn: {
    backgroundColor: '#0284C7',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  btnDisabled: { opacity: 0.5 },
  btnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
});

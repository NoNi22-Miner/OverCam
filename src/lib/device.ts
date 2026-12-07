import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { supabase } from './supabase';

const DEVICE_KEY_STORAGE = 'overcam:device-key';

let cachedKey: string | null = null;

export async function loadCameraDeviceKey(): Promise<string> {
  if (cachedKey) return cachedKey;
  const existing = await AsyncStorage.getItem(DEVICE_KEY_STORAGE);
  if (existing && existing.length >= 8) {
    cachedKey = existing;
    return existing;
  }
  const fresh = `oc-${Crypto.randomUUID()}`;
  cachedKey = fresh;
  await AsyncStorage.setItem(DEVICE_KEY_STORAGE, fresh);
  return fresh;
}

function appVersion(): string {
  return String(Constants.expoConfig?.version ?? '1.0.0');
}

function modelName(): string {
  if (Platform.OS === 'ios') return 'iPhone (OverCam)';
  if (Platform.OS === 'android') return 'Android (OverCam)';
  return 'Web (OverCam)';
}

export type CameraDeviceGate =
  | { ok: true; offline?: boolean }
  | { ok: false; code: 'replace_required' | 'revoked' | 'bound_elsewhere' | 'role_not_allowed' };

export async function registerCameraDevice(replace = false): Promise<CameraDeviceGate> {
  const key = await loadCameraDeviceKey();
  const { data, error } = await supabase.rpc('register_camera_device', {
    p_device_key: key,
    p_model: modelName(),
    p_os_name: Platform.OS,
    p_os_version: String(Platform.Version ?? ''),
    p_app_version: appVersion(),
    p_place: null,
    p_replace: replace,
  });
  if (error) {
    if (/network|fetch|offline/i.test(error.message)) return { ok: true, offline: true };
    throw new Error(error.message);
  }
  const row = (data ?? {}) as { ok?: boolean; code?: string };
  if (row.ok) return { ok: true };
  if (
    row.code === 'replace_required' ||
    row.code === 'revoked' ||
    row.code === 'bound_elsewhere' ||
    row.code === 'role_not_allowed'
  ) {
    return { ok: false, code: row.code };
  }
  return { ok: true };
}

export async function releaseOwnerCameraDevice(): Promise<void> {
  const key = await loadCameraDeviceKey();
  const { error } = await supabase.rpc('release_owner_camera_device', { p_device_key: key });
  if (error) throw new Error(error.message);
}

export async function releaseCameraDevice(userId: string): Promise<void> {
  const { error } = await supabase.rpc('release_camera_device', { p_user_id: userId });
  if (error) throw new Error(error.message);
}

export type CameraDeviceRow = {
  id: string;
  user_id: string;
  device_key: string;
  model: string | null;
  os_name: string | null;
  os_version: string | null;
  app_version: string | null;
  signed_in_at: string;
  last_seen_at: string;
  revoked_at: string | null;
  profiles: {
    display_name: string | null;
    role: string | null;
    user_code: string | null;
    bound_camera_device_key: string | null;
  } | null;
};

export async function listCameraDevices(): Promise<CameraDeviceRow[]> {
  const { data, error } = await supabase
    .from('member_devices')
    .select(
      'id, user_id, device_key, model, os_name, os_version, app_version, signed_in_at, last_seen_at, revoked_at, profiles(display_name, role, user_code, bound_camera_device_key)',
    )
    .eq('app_kind', 'overcam')
    .is('revoked_at', null)
    .order('last_seen_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as CameraDeviceRow[];
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  getDriveStatus,
  getMyProfile,
  getTeamBrand,
  getTeamStampSettings,
  listGrades,
  listLocations,
  listProducts,
  setTeamStampSettings,
} from './api';
import { registerCameraDevice, type CameraDeviceGate } from './device';
import { supabase } from './supabase';
import {
  DEFAULT_STAMP_CONFIG,
  type DriveStatus,
  type GradeTerm,
  type LangCode,
  type Location,
  type Product,
  type Profile,
  type SocialTarget,
  type StampConfig,
  type TeamBrand,
} from './types';

const PREFS_KEY = 'overcam:prefs';
const LAST_BRAND_KEY = 'overcam:last-brand';
const CACHE_PREFIX = 'overcam:cache:';

type LocalPrefs = {
  uiLang: LangCode;
  socialTarget: SocialTarget;
  defaultReminderMinutes: number;
  saveToGallery: boolean;
  localPtOverride: string;
};

const DEFAULT_PREFS: LocalPrefs = {
  uiLang: 'en',
  socialTarget: 'whatsapp',
  defaultReminderMinutes: 30,
  saveToGallery: true,
  localPtOverride: '',
};

type AuthContextValue = {
  ready: boolean;
  accountLoading: boolean;
  accountError: string | null;
  online: boolean;
  session: Session | null;
  profile: Profile | null;
  brand: TeamBrand | null;
  deviceGate: CameraDeviceGate | null;
  locations: Location[];
  products: Product[];
  grades: GradeTerm[];
  stampLang: LangCode;
  stampConfig: StampConfig;
  /** Effective PT/Company name displayed on Timemark stamp (local override -> team stamp PT -> team name). */
  effectivePtName: string;
  driveStatus: DriveStatus;
  prefs: LocalPrefs;
  updatePrefs: (patch: Partial<LocalPrefs>) => Promise<void>;
  saveTeamTimemark: (lang: LangCode, config: StampConfig) => Promise<void>;
  refreshCatalog: () => Promise<void>;
  refreshDriveStatus: () => Promise<void>;
  replaceOwnerCameraSlot: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [brand, setBrand] = useState<TeamBrand | null>(null);
  const [deviceGate, setDeviceGate] = useState<CameraDeviceGate | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [grades, setGrades] = useState<GradeTerm[]>([]);
  const [stampLang, setStampLang] = useState<LangCode>('en');
  const [stampConfig, setStampConfig] = useState<StampConfig>(DEFAULT_STAMP_CONFIG);
  const [driveStatus, setDriveStatus] = useState<DriveStatus>({
    connected: false,
    owner_email: null,
    connected_at: null,
    client_id: null,
  });
  const [prefs, setPrefs] = useState<LocalPrefs>(DEFAULT_PREFS);

  useEffect(() => {
    const unsub = NetInfo.addEventListener((s) => {
      setOnline(!!s.isConnected && s.isInternetReachable !== false);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(PREFS_KEY), AsyncStorage.getItem(LAST_BRAND_KEY)])
      .then(([rawPrefs, rawBrand]) => {
        if (rawPrefs) setPrefs({ ...DEFAULT_PREFS, ...(JSON.parse(rawPrefs) as Partial<LocalPrefs>) });
        if (rawBrand) setBrand(JSON.parse(rawBrand) as TeamBrand);
      })
      .catch(() => {});
  }, []);

  const updatePrefs = useCallback(async (patch: Partial<LocalPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const cacheWrite = async (uid: string, key: string, val: unknown) => {
    await AsyncStorage.setItem(`${CACHE_PREFIX}${uid}:${key}`, JSON.stringify(val)).catch(() => {});
  };
  const cacheRead = async <T,>(uid: string, key: string): Promise<T | null> => {
    try {
      const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}${uid}:${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  };

  const refreshDriveStatus = useCallback(async () => {
    try {
      const st = await getDriveStatus();
      setDriveStatus(st);
    } catch {
      // Keep last known drive status when offline or before Edge Function is deployed
    }
  }, []);

  const loadAccountData = useCallback(
    async (sess: Session) => {
      const uid = sess.user.id;
      setAccountLoading(true);
      setAccountError(null);
      // Hydrate from local cache first so app opens instantly even offline.
      const [cProf, cBrand, cLocs, cProds, cGrades, cStamp] = await Promise.all([
        cacheRead<Profile>(uid, 'profile'),
        cacheRead<TeamBrand>(uid, 'brand'),
        cacheRead<Location[]>(uid, 'locations'),
        cacheRead<Product[]>(uid, 'products'),
        cacheRead<GradeTerm[]>(uid, 'grades'),
        cacheRead<{ lang: LangCode; cfg: StampConfig }>(uid, 'stamp'),
      ]);
      if (cProf) setProfile(cProf);
      if (cBrand) setBrand(cBrand);
      if (cLocs) setLocations(cLocs);
      if (cProds) setProducts(cProds);
      if (cGrades) setGrades(cGrades);
      if (cStamp) {
        setStampLang(cStamp.lang);
        setStampConfig({ ...DEFAULT_STAMP_CONFIG, ...cStamp.cfg });
      }

      try {
        const prof = await getMyProfile(uid);
        setProfile(prof);
        if (prof) await cacheWrite(uid, 'profile', prof);
        if (!prof || !prof.team_id || !prof.is_active) {
          setDeviceGate({ ok: false, code: 'role_not_allowed' });
          return;
        }
        if (prof.role === 'onlooker') {
          setDeviceGate({ ok: false, code: 'role_not_allowed' });
          return;
        }

        const gate = await registerCameraDevice(false);
        setDeviceGate(gate);
        if (!gate.ok) return;

        const [b, allLocs, prods, grds] = await Promise.all([
          getTeamBrand(prof.team_id),
          listLocations(),
          listProducts(),
          listGrades(),
        ]);

        const allowedLocs = prof.all_locations
          ? allLocs
          : allLocs.filter((l) => prof.location_ids.includes(l.id));

        setBrand(b);
        if (b) await AsyncStorage.setItem(LAST_BRAND_KEY, JSON.stringify(b)).catch(() => {});
        setLocations(allowedLocs);
        setProducts(prods);
        setGrades(grds);
        await Promise.all([
          cacheWrite(uid, 'brand', b),
          cacheWrite(uid, 'locations', allowedLocs),
          cacheWrite(uid, 'products', prods),
          cacheWrite(uid, 'grades', grds),
        ]);

        try {
          const st = await getTeamStampSettings();
          setStampLang(st.stamp_language);
          setStampConfig(st.stamp_config);
          await cacheWrite(uid, 'stamp', { lang: st.stamp_language, cfg: st.stamp_config });
        } catch {
          // Graceful fallback if companion SQL migration hasn't been applied yet
        }

        await refreshDriveStatus();
      } catch (err) {
        // Offline fallback: if we already have cached profile, allow offline operation
        if (cProf && cProf.role !== 'onlooker') {
          setDeviceGate({ ok: true, offline: true });
        } else {
          setAccountError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        setAccountLoading(false);
      }
    },
    [refreshDriveStatus],
  );

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (data.session) await loadAccountData(data.session);
      if (active) setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, next) => {
      setSession(next);
      if (next) {
        await loadAccountData(next);
      } else {
        setProfile(null);
        setDeviceGate(null);
        setAccountError(null);
        setAccountLoading(false);
        setLocations([]);
        setProducts([]);
        setGrades([]);
      }
      setReady(true);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadAccountData]);

  const refreshCatalog = useCallback(async () => {
    if (session) await loadAccountData(session);
  }, [session, loadAccountData]);

  const replaceOwnerCameraSlot = useCallback(async () => {
    const gate = await registerCameraDevice(true);
    setDeviceGate(gate);
    if (gate.ok && session) await loadAccountData(session);
  }, [session, loadAccountData]);

  const saveTeamTimemark = useCallback(
    async (lang: LangCode, config: StampConfig) => {
      const saved = await setTeamStampSettings(lang, config);
      setStampLang(saved.stamp_language);
      setStampConfig(saved.stamp_config);
      if (session) {
        await cacheWrite(session.user.id, 'stamp', { lang: saved.stamp_language, cfg: saved.stamp_config });
      }
    },
    [session],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const effectivePtName =
    prefs.localPtOverride.trim() ||
    stampConfig.pt_name.trim() ||
    brand?.team_name ||
    'OverCam';

  return (
    <AuthContext.Provider
      value={{
        ready,
        accountLoading,
        accountError,
        online,
        session,
        profile,
        brand,
        deviceGate,
        locations,
        products,
        grades,
        stampLang,
        stampConfig,
        effectivePtName,
        driveStatus,
        prefs,
        updatePrefs,
        saveTeamTimemark,
        refreshCatalog,
        refreshDriveStatus,
        replaceOwnerCameraSlot,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

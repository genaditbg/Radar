import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Map as MapIcon,
  Settings,
  Share2,
  Users,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { useGeolocation } from './hooks/useGeolocation';
import {
  clearStaleActiveFamily,
  ensureUserProfile,
  leaveFamilyCircle,
  normalizeFamilyCode,
  syncMemberLocation,
  updateMemberPreferences,
} from './services/familyService';
import {
  stopBackgroundTracker,
  syncBackgroundTracker,
} from './services/backgroundTracker';
import { Family, FamilyMember, MapLayerId, UserProfile } from './types';
import { haversineMeters } from './utils/geo';
import { FamilyMap } from './components/FamilyMap';
import { FamilyMembersList } from './components/FamilyMembersList';
import { FamilySetupView } from './components/FamilySetupView';
import { OfflineBanner } from './components/OfflineBanner';
import { OnboardingAuth } from './components/OnboardingAuth';
import { SettingsPanel } from './components/SettingsPanel';

type ActiveTab = 'map' | 'family' | 'settings';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [family, setFamily] = useState<Family | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [selectedMemberUid, setSelectedMemberUid] = useState<string | null>(null);
  const [focusCounter, setFocusCounter] = useState(0);
  const [mapLayer, setMapLayer] = useState<MapLayerId>('osm');

  const [mobileTab, setMobileTab] = useState<ActiveTab>('map');
  const [desktopTab, setDesktopTab] = useState<'family' | 'settings'>('family');
  const [authRedirectError, setAuthRedirectError] = useState<string | null>(null);

  const lastSyncedRef = useRef<{ lat: number; lng: number; timeMs: number } | null>(null);

  const inviteCodeFromUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('join') || '';
    return normalizeFamilyCode(raw);
  }, []);

  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      console.error('Redirect auth error:', err);
      setAuthRedirectError(err instanceof Error ? err.message : String(err));
    });
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setUserProfile(null);
      return;
    }

    let active = true;
    void ensureUserProfile(user).catch((err) => {
      console.error('Failed ensuring profile:', err);
    });

    const userPath = `users/${user.uid}`;
    const unsub = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (!active) return;
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, userPath);
      },
    );

    return () => {
      active = false;
      unsub();
    };
  }, [authReady, user?.uid]);

  const activeFamilyId = userProfile?.activeFamilyId || '';

  useEffect(() => {
    if (!authReady || !user || !activeFamilyId) {
      setFamily(null);
      setMembers([]);
      return;
    }

    let cancelled = false;
    let unsubFamily: (() => void) | null = null;
    let unsubMembers: (() => void) | null = null;

    const initFamilySubscriptions = async () => {
      let selfSnap;
      try {
        selfSnap = await getDoc(doc(db, 'families', activeFamilyId, 'members', user.uid));
      } catch {
        selfSnap = null;
      }

      if (cancelled) return;
      if (!selfSnap || !selfSnap.exists()) {
        await clearStaleActiveFamily(user.uid).catch(() => {});
        return;
      }

      const familyPath = `families/${activeFamilyId}`;
      unsubFamily = onSnapshot(
        doc(db, 'families', activeFamilyId),
        (snap) => {
          if (snap.exists()) {
            setFamily(snap.data() as Family);
          } else {
            setFamily(null);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, familyPath),
      );

      const membersPath = `families/${activeFamilyId}/members`;
      const membersQuery = query(
        collection(db, 'families', activeFamilyId, 'members'),
        where('familyId', '==', activeFamilyId),
        limit(25),
      );
      unsubMembers = onSnapshot(
        membersQuery,
        (snap) => {
          const list = snap.docs.map((d) => d.data() as FamilyMember);
          list.sort((a, b) => {
            if (a.uid === user.uid) return -1;
            if (b.uid === user.uid) return 1;
            return a.displayName.localeCompare(b.displayName, 'bg');
          });
          setMembers(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, membersPath),
      );
    };

    void initFamilySubscriptions();

    return () => {
      cancelled = true;
      unsubFamily?.();
      unsubMembers?.();
    };
  }, [authReady, user?.uid, activeFamilyId]);

  const currentMember = useMemo(
    () => members.find((m) => m.uid === user?.uid),
    [members, user?.uid],
  );

  const shouldWatchGps = Boolean(user && (!activeFamilyId || currentMember?.isSharing !== false));
  const { coords, geoError, isLocating, battery, refreshPosition } = useGeolocation(shouldWatchGps);

  useEffect(() => {
    if (!user || !activeFamilyId || !currentMember || !coords) return;
    if (!currentMember.isSharing) return;

    const rawMember = currentMember as unknown as Record<string, unknown>;
    const hasLegacyFields =
      'roleLabel' in rawMember || 'isSosActive' in rawMember || 'sosMessage' in rawMember;

    const prev = lastSyncedRef.current;
    const now = Date.now();
    if (prev && !hasLegacyFields) {
      const elapsedMs = now - prev.timeMs;
      const movedMeters = haversineMeters(prev.lat, prev.lng, coords.lat, coords.lng);
      if (elapsedMs < 15000 && movedMeters < 15) {
        return;
      }
    }

    lastSyncedRef.current = { lat: coords.lat, lng: coords.lng, timeMs: now };
    void syncMemberLocation({
      familyId: activeFamilyId,
      uid: user.uid,
      coords,
      battery,
      stripLegacyFields: hasLegacyFields,
    }).catch((err) => {
      console.error('GPS sync error:', err);
    });
  }, [user, activeFamilyId, currentMember, coords, battery]);

  useEffect(() => {
    if (!authReady) return;
    if (!user || !activeFamilyId || !currentMember) {
      return;
    }

    if (currentMember.isSharing && user.refreshToken) {
      void syncBackgroundTracker({
        uid: user.uid,
        familyId: activeFamilyId,
        refreshToken: user.refreshToken,
        enabled: true,
      });
    } else if (!currentMember.isSharing) {
      void stopBackgroundTracker();
    }
  }, [authReady, user, activeFamilyId, currentMember?.isSharing]);

  const handleSignIn = useCallback(async () => {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    if (cap?.isNativePlatform?.()) {
      await signInWithRedirect(auth, googleProvider);
      return;
    }
    await signInWithPopup(auth, googleProvider);
  }, []);

  const handleSignOut = useCallback(async () => {
    lastSyncedRef.current = null;
    await stopBackgroundTracker();
    await signOut(auth);
  }, []);

  const handleFocusMember = useCallback((uid: string) => {
    setSelectedMemberUid(uid);
    setFocusCounter((c) => c + 1);
    setMobileTab('map');
  }, []);

  const handleToggleSharing = useCallback(
    async (nextVal: boolean) => {
      if (!user || !activeFamilyId) return;
      await updateMemberPreferences({
        familyId: activeFamilyId,
        uid: user.uid,
        isSharing: nextVal,
      });
      if (nextVal && user.refreshToken) {
        await syncBackgroundTracker({
          uid: user.uid,
          familyId: activeFamilyId,
          refreshToken: user.refreshToken,
          enabled: true,
        });
      } else {
        await stopBackgroundTracker();
      }
    },
    [user, activeFamilyId],
  );

  const handleUpdateProfile = useCallback(
    async (displayName: string) => {
      if (!user || !activeFamilyId) return;
      await updateMemberPreferences({
        familyId: activeFamilyId,
        uid: user.uid,
        displayName,
      });
    },
    [user, activeFamilyId],
  );

  const handleLeaveFamily = useCallback(async () => {
    if (!user || !activeFamilyId) return;
    lastSyncedRef.current = null;
    await stopBackgroundTracker();
    await leaveFamilyCircle(user.uid, activeFamilyId);
  }, [user, activeFamilyId]);

  const handleOpenInvite = useCallback(() => {
    setDesktopTab('settings');
    setMobileTab('settings');
  }, []);

  if (!authReady || (user && userProfile === null)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-teal-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="mt-4 text-sm font-semibold text-slate-700">Зареждане на Семеен Радар...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <OnboardingAuth
          onSignIn={handleSignIn}
          inviteCodeFromUrl={inviteCodeFromUrl}
          externalError={authRedirectError}
        />
        <OfflineBanner />
      </>
    );
  }

  if (!activeFamilyId) {
    return (
      <>
        <FamilySetupView
          user={user}
          initialInviteCode={inviteCodeFromUrl}
          coords={coords}
          battery={battery}
          onFamilyReady={() => {
            if (window.location.search.includes('join=')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
          onSignOut={handleSignOut}
        />
        <OfflineBanner />
      </>
    );
  }

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-slate-50 overflow-hidden">
      <header className="h-[52px] lg:h-14 shrink-0 border-b border-slate-200 bg-white px-4 lg:px-6 flex items-center justify-between gap-4 lg:gap-8 z-30 pt-safe">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-base lg:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Семеен Радар
          </span>
        </div>

        <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold">
          <button
            type="button"
            onClick={() => setDesktopTab('family')}
            className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
              desktopTab === 'family'
                ? 'text-teal-700 underline underline-offset-8 decoration-2'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Семейство ({members.length})
          </button>
          <button
            type="button"
            onClick={() => setDesktopTab('settings')}
            className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
              desktopTab === 'settings'
                ? 'text-teal-700 underline underline-offset-8 decoration-2'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Настройки
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleOpenInvite}
            className="min-h-[40px] lg:min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-teal-700 px-3.5 lg:px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>Покани член</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden relative">
        <aside className="hidden lg:flex lg:w-[390px] xl:w-[420px] shrink-0 border-r border-slate-200 bg-white flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">
                {family?.name || 'Семейство'}
              </p>
              <p className="text-xs text-slate-500">
                Код: <span className="font-mono font-semibold text-slate-700">{family?.inviteCode}</span>
                {' · '}
                {members.length} {members.length === 1 ? 'телефон' : 'телефона'}
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {desktopTab === 'family' && (
              <FamilyMembersList
                members={members}
                currentUid={user.uid}
                selectedMemberUid={selectedMemberUid}
                onSelectMember={handleFocusMember}
              />
            )}
            {desktopTab === 'settings' && (
              <SettingsPanel
                family={family}
                currentMember={currentMember}
                coords={coords}
                geoError={geoError}
                isLocating={isLocating}
                onRefreshGps={refreshPosition}
                onToggleSharing={handleToggleSharing}
                onUpdateProfile={handleUpdateProfile}
                onLeaveFamily={handleLeaveFamily}
                onSignOut={handleSignOut}
              />
            )}
          </div>
        </aside>

        <main
          className={`flex-1 relative ${
            mobileTab === 'map' ? 'block' : 'hidden lg:block'
          }`}
        >
          <FamilyMap
            members={members}
            currentUid={user.uid}
            myCoords={coords}
            selectedMemberUid={selectedMemberUid}
            focusRequestCounter={focusCounter}
            mapLayer={mapLayer}
            onChangeLayer={setMapLayer}
            onSelectMember={(uid) => setSelectedMemberUid(uid)}
          />
        </main>

        {mobileTab !== 'map' && (
          <section className="lg:hidden flex-1 bg-white overflow-y-auto">
            {mobileTab === 'family' && (
              <>
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      {family?.name || 'Семейство'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Код за покана: <span className="font-mono font-bold text-slate-700">{family?.inviteCode}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileTab('settings')}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-teal-700 whitespace-nowrap"
                  >
                    Покана
                  </button>
                </div>
                <FamilyMembersList
                  members={members}
                  currentUid={user.uid}
                  selectedMemberUid={selectedMemberUid}
                  onSelectMember={handleFocusMember}
                />
              </>
            )}
            {mobileTab === 'settings' && (
              <SettingsPanel
                family={family}
                currentMember={currentMember}
                coords={coords}
                geoError={geoError}
                isLocating={isLocating}
                onRefreshGps={refreshPosition}
                onToggleSharing={handleToggleSharing}
                onUpdateProfile={handleUpdateProfile}
                onLeaveFamily={handleLeaveFamily}
                onSignOut={handleSignOut}
              />
            )}
          </section>
        )}
      </div>

      <nav
        aria-label="Основна навигация"
        className="lg:hidden shrink-0 h-[60px] pb-safe border-t border-slate-200 bg-white/95 backdrop-blur-md grid grid-cols-3 items-center z-30"
      >
        <button
          type="button"
          onClick={() => setMobileTab('map')}
          className={`min-h-[44px] flex flex-col items-center justify-center ${
            mobileTab === 'map' ? 'text-teal-700' : 'text-slate-500'
          }`}
        >
          <MapIcon className="w-5 h-5" />
          <span className="text-[11px] font-semibold mt-0.5 whitespace-nowrap">Карта</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('family')}
          className={`min-h-[44px] flex flex-col items-center justify-center ${
            mobileTab === 'family' ? 'text-teal-700' : 'text-slate-500'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-[11px] font-semibold mt-0.5 whitespace-nowrap">
            Семейство ({members.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('settings')}
          className={`min-h-[44px] flex flex-col items-center justify-center ${
            mobileTab === 'settings' ? 'text-teal-700' : 'text-slate-500'
          }`}
        >
          <Settings className="w-5 h-5" />
          <span className="text-[11px] font-semibold mt-0.5 whitespace-nowrap">Настройки</span>
        </button>
      </nav>

      <OfflineBanner />
    </div>
  );
}

import { User } from 'firebase/auth';
import {
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  BatteryState,
  Family,
  GeoCoordsState,
  SCHEMA_LIMITS,
  UserProfile,
} from '../types';

const AVATAR_COLORS = [
  '#0F766E',
  '#0284C7',
  '#4F46E5',
  '#D97706',
  '#059669',
  '#7C3AED',
  '#DB2777',
];

function clampStr(val: string, maxLen: number, fallback = ''): string {
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function clampLat(lat: number): number {
  if (!Number.isFinite(lat)) return 42.6977;
  return Math.min(90, Math.max(-90, lat));
}

function clampLng(lng: number): number {
  if (!Number.isFinite(lng)) return 23.3219;
  return Math.min(180, Math.max(-180, lng));
}

function clampAccuracy(acc: number): number {
  if (!Number.isFinite(acc)) return 50;
  return Math.min(100000, Math.max(0, Math.round(acc)));
}

function clampSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 0;
  return Math.min(500, Math.max(0, Number(speed.toFixed(1))));
}

function clampBattery(level: number): number {
  if (!Number.isFinite(level)) return -1;
  return Math.min(100, Math.max(-1, Math.round(level)));
}

export function generateFamilyInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'FAM-';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function normalizeFamilyCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, SCHEMA_LIMITS.MAX_FAMILY_ID);
}

export function pickAvatarColor(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i++) {
    sum += seed.charCodeAt(i);
  }
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const displayName = clampStr(
      user.displayName || user.email?.split('@')[0] || 'Потребител',
      SCHEMA_LIMITS.MAX_USER_NAME,
      'Потребител',
    );
    const email = clampStr(user.email || 'user@example.com', 160, 'user@example.com');

    await setDoc(userRef, {
      uid: user.uid,
      displayName,
      email,
      activeFamilyId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const createdSnap = await getDoc(userRef);
    return createdSnap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchFamilyByCode(inviteCode: string): Promise<Family | null> {
  const normalized = normalizeFamilyCode(inviteCode);
  if (normalized.length < SCHEMA_LIMITS.MIN_FAMILY_ID) return null;
  const path = `families/${normalized}`;
  try {
    const snap = await getDoc(doc(db, 'families', normalized));
    if (!snap.exists()) return null;
    return snap.data() as Family;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createFamilyCircle(params: {
  user: User;
  familyName: string;
  displayName: string;
  coords: GeoCoordsState | null;
  battery: BatteryState;
}): Promise<string> {
  const { user, familyName, displayName, coords, battery } = params;
  const familyId = generateFamilyInviteCode();
  const safeFamilyName = clampStr(familyName, SCHEMA_LIMITS.MAX_FAMILY_NAME, 'Моето семейство');
  const safeDisplayName = clampStr(
    displayName || user.displayName || 'Член',
    SCHEMA_LIMITS.MAX_DISPLAY_NAME,
    'Член',
  );

  const path = `families/${familyId}`;
  try {
    const batch = writeBatch(db);
    const familyRef = doc(db, 'families', familyId);
    const memberRef = doc(db, 'families', familyId, 'members', user.uid);
    const userRef = doc(db, 'users', user.uid);

    batch.set(familyRef, {
      id: familyId,
      name: safeFamilyName,
      ownerId: user.uid,
      inviteCode: familyId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(memberRef, {
      uid: user.uid,
      familyId,
      displayName: safeDisplayName,
      role: 'owner',
      avatarColor: pickAvatarColor(user.uid),
      lat: clampLat(coords?.lat ?? 42.6977),
      lng: clampLng(coords?.lng ?? 23.3219),
      accuracy: clampAccuracy(coords?.accuracy ?? 100),
      speed: clampSpeed(coords?.speed ?? 0),
      batteryLevel: clampBattery(battery.level),
      isCharging: Boolean(battery.charging),
      isSharing: true,
      lastSeenAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(userRef, {
      displayName: clampStr(safeDisplayName, SCHEMA_LIMITS.MAX_USER_NAME, 'Потребител'),
      activeFamilyId: familyId,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return familyId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function joinFamilyCircle(params: {
  user: User;
  inviteCode: string;
  displayName: string;
  coords: GeoCoordsState | null;
  battery: BatteryState;
}): Promise<string> {
  const { user, inviteCode, displayName, coords, battery } = params;
  const familyId = normalizeFamilyCode(inviteCode);
  if (familyId.length < SCHEMA_LIMITS.MIN_FAMILY_ID) {
    throw new Error('Невалиден семеен код. Въведете поне 4 символа.');
  }

  const existingFamily = await fetchFamilyByCode(familyId);
  if (!existingFamily) {
    throw new Error('Не е намерено семейство с този код. Проверете кода и опитайте отново.');
  }

  const safeDisplayName = clampStr(
    displayName || user.displayName || 'Член',
    SCHEMA_LIMITS.MAX_DISPLAY_NAME,
    'Член',
  );
  const path = `families/${familyId}/members/${user.uid}`;

  try {
    const memberRef = doc(db, 'families', familyId, 'members', user.uid);
    const existingMemberSnap = await getDoc(memberRef);
    const batch = writeBatch(db);

    if (existingMemberSnap.exists()) {
      batch.update(memberRef, {
        displayName: safeDisplayName,
        lat: clampLat(coords?.lat ?? 42.6977),
        lng: clampLng(coords?.lng ?? 23.3219),
        accuracy: clampAccuracy(coords?.accuracy ?? 100),
        speed: clampSpeed(coords?.speed ?? 0),
        batteryLevel: clampBattery(battery.level),
        isCharging: Boolean(battery.charging),
        isSharing: true,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(memberRef, {
        uid: user.uid,
        familyId,
        displayName: safeDisplayName,
        role: 'member',
        avatarColor: pickAvatarColor(user.uid),
        lat: clampLat(coords?.lat ?? 42.6977),
        lng: clampLng(coords?.lng ?? 23.3219),
        accuracy: clampAccuracy(coords?.accuracy ?? 100),
        speed: clampSpeed(coords?.speed ?? 0),
        batteryLevel: clampBattery(battery.level),
        isCharging: Boolean(battery.charging),
        isSharing: true,
        lastSeenAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'users', user.uid), {
      displayName: clampStr(safeDisplayName, SCHEMA_LIMITS.MAX_USER_NAME, 'Потребител'),
      activeFamilyId: familyId,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return familyId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function leaveFamilyCircle(uid: string, familyId: string): Promise<void> {
  const path = `families/${familyId}/members/${uid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'families', familyId, 'members', uid));
    batch.update(doc(db, 'users', uid), {
      activeFamilyId: '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearStaleActiveFamily(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeFamilyId: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncMemberLocation(params: {
  familyId: string;
  uid: string;
  coords: GeoCoordsState;
  battery: BatteryState;
  stripLegacyFields?: boolean;
}): Promise<void> {
  const { familyId, uid, coords, battery, stripLegacyFields } = params;
  const path = `families/${familyId}/members/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      lat: clampLat(coords.lat),
      lng: clampLng(coords.lng),
      accuracy: clampAccuracy(coords.accuracy),
      speed: clampSpeed(coords.speed),
      batteryLevel: clampBattery(battery.level),
      isCharging: Boolean(battery.charging),
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (stripLegacyFields) {
      payload.roleLabel = deleteField();
      payload.isSosActive = deleteField();
      payload.sosMessage = deleteField();
    }
    await updateDoc(doc(db, 'families', familyId, 'members', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMemberPreferences(params: {
  familyId: string;
  uid: string;
  displayName?: string;
  isSharing?: boolean;
}): Promise<void> {
  const { familyId, uid, displayName, isSharing } = params;
  const path = `families/${familyId}/members/${uid}`;
  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (displayName !== undefined) {
    updates.displayName = clampStr(displayName, SCHEMA_LIMITS.MAX_DISPLAY_NAME, 'Член');
  }
  if (isSharing !== undefined) {
    updates.isSharing = Boolean(isSharing);
  }

  try {
    await updateDoc(doc(db, 'families', familyId, 'members', uid), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

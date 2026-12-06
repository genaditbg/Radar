import { Timestamp } from 'firebase/firestore';

export const SCHEMA_LIMITS = {
  MAX_DISPLAY_NAME: 50,
  MAX_USER_NAME: 60,
  MAX_FAMILY_NAME: 60,
  MIN_FAMILY_ID: 4,
  MAX_FAMILY_ID: 32,
} as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  activeFamilyId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Family {
  id: string;
  name: string;
  ownerId: string;
  inviteCode: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface FamilyMember {
  uid: string;
  familyId: string;
  displayName: string;
  role: 'owner' | 'member';
  avatarColor: string;
  lat: number;
  lng: number;
  accuracy: number;
  speed: number;
  batteryLevel: number;
  isCharging: boolean;
  isSharing: boolean;
  lastSeenAt: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface GeoCoordsState {
  lat: number;
  lng: number;
  accuracy: number;
  speed: number;
  updatedAtMs: number;
}

export interface BatteryState {
  level: number;
  charging: boolean;
}

export type MapLayerId = 'osm' | 'carto' | 'topo';

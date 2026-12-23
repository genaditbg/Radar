import firebaseConfig from '../../firebase-applet-config.json';

export interface BackgroundTrackerStatus {
  supported: boolean;
  running: boolean;
  hasLocationPermission: boolean;
  hasBackgroundLocation: boolean;
  hasNotificationPermission: boolean;
  ignoringBatteryOptimizations: boolean;
  started?: boolean;
}

interface BackgroundTrackerNativePlugin {
  configureAndStart: (options: {
    uid: string;
    familyId: string;
    refreshToken: string;
    apiKey: string;
    projectId: string;
    databaseId: string;
    enabled: boolean;
  }) => Promise<BackgroundTrackerStatus>;
  stop: () => Promise<BackgroundTrackerStatus>;
  getStatus: () => Promise<BackgroundTrackerStatus>;
  requestBackgroundLocation: () => Promise<BackgroundTrackerStatus>;
  requestNotificationPermission: () => Promise<BackgroundTrackerStatus>;
  openBatterySettings: () => Promise<void>;
  openAppSettings: () => Promise<void>;
}

interface CapacitorWindow {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      BackgroundTracker?: BackgroundTrackerNativePlugin;
    };
  };
}

function getNativePlugin(): BackgroundTrackerNativePlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as CapacitorWindow).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.BackgroundTracker ?? null;
}

export function isNativeBackgroundTrackerAvailable(): boolean {
  return getNativePlugin() !== null;
}

export async function syncBackgroundTracker(params: {
  uid: string;
  familyId: string;
  refreshToken: string;
  enabled: boolean;
}): Promise<BackgroundTrackerStatus | null> {
  const plugin = getNativePlugin();
  if (!plugin) return null;
  try {
    return await plugin.configureAndStart({
      uid: params.uid,
      familyId: params.familyId,
      refreshToken: params.refreshToken,
      apiKey: firebaseConfig.apiKey,
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
      enabled: params.enabled,
    });
  } catch (err) {
    console.warn('BackgroundTracker configure failed:', err);
    return null;
  }
}

export async function stopBackgroundTracker(): Promise<BackgroundTrackerStatus | null> {
  const plugin = getNativePlugin();
  if (!plugin) return null;
  try {
    return await plugin.stop();
  } catch (err) {
    console.warn('BackgroundTracker stop failed:', err);
    return null;
  }
}

export async function getBackgroundTrackerStatus(): Promise<BackgroundTrackerStatus | null> {
  const plugin = getNativePlugin();
  if (!plugin) return null;
  try {
    return await plugin.getStatus();
  } catch {
    return null;
  }
}

export async function requestBackgroundLocationPermission(): Promise<BackgroundTrackerStatus | null> {
  const plugin = getNativePlugin();
  if (!plugin) return null;
  try {
    return await plugin.requestBackgroundLocation();
  } catch {
    return null;
  }
}

export async function requestNotificationPermission(): Promise<BackgroundTrackerStatus | null> {
  const plugin = getNativePlugin();
  if (!plugin) return null;
  try {
    return await plugin.requestNotificationPermission();
  } catch {
    return null;
  }
}

export async function openBatteryOptimizationSettings(): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin) return;
  try {
    await plugin.openBatterySettings();
  } catch {
    // Ignore
  }
}

export async function openAppLocationSettings(): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin) return;
  try {
    await plugin.openAppSettings();
  } catch {
    // Ignore
  }
}

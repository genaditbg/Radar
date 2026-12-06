import { useCallback, useEffect, useState } from 'react';
import { BatteryState, GeoCoordsState } from '../types';

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

export function useGeolocation(enabled: boolean) {
  const [coords, setCoords] = useState<GeoCoordsState | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [battery, setBattery] = useState<BatteryState>({ level: -1, charging: false });

  useEffect(() => {
    let batteryRef: BatteryManagerLike | null = null;
    let mounted = true;

    const nav = navigator as unknown as {
      getBattery?: () => Promise<BatteryManagerLike>;
    };

    const syncBattery = () => {
      if (!batteryRef || !mounted) return;
      setBattery({
        level: Math.min(100, Math.max(0, Math.round(batteryRef.level * 100))),
        charging: Boolean(batteryRef.charging),
      });
    };

    if (typeof nav.getBattery === 'function') {
      nav
        .getBattery()
        .then((bm) => {
          if (!mounted) return;
          batteryRef = bm;
          syncBattery();
          bm.addEventListener('levelchange', syncBattery);
          bm.addEventListener('chargingchange', syncBattery);
        })
        .catch(() => {
          // Battery API unavailable on some browsers
        });
    }

    return () => {
      mounted = false;
      if (batteryRef) {
        batteryRef.removeEventListener('levelchange', syncBattery);
        batteryRef.removeEventListener('chargingchange', syncBattery);
      }
    };
  }, []);

  const refreshPosition = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGeoError('Устройството не поддържа GPS геолокация.');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoError(null);
        setIsLocating(false);
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.min(100000, Math.max(0, Math.round(pos.coords.accuracy || 15))),
          speed:
            pos.coords.speed !== null && Number.isFinite(pos.coords.speed)
              ? Math.min(500, Math.max(0, Number((pos.coords.speed * 3.6).toFixed(1))))
              : 0,
          updatedAtMs: Date.now(),
        });
      },
      (err) => {
        setIsLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError('Достъпът до местоположението (GPS) е отказан. Разрешете го в настройките на браузъра.');
        } else if (err.code === err.TIMEOUT) {
          setGeoError('Изчакването за GPS сигнал изтече. Опитайте отново на открито.');
        } else {
          setGeoError('GPS сигналът временно не е наличен.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 10000,
      },
    );
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (!('geolocation' in navigator)) {
      setGeoError('Устройството не поддържа GPS геолокация.');
      return;
    }

    setIsLocating(true);
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGeoError(null);
        setIsLocating(false);
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.min(100000, Math.max(0, Math.round(pos.coords.accuracy || 15))),
          speed:
            pos.coords.speed !== null && Number.isFinite(pos.coords.speed)
              ? Math.min(500, Math.max(0, Number((pos.coords.speed * 3.6).toFixed(1))))
              : 0,
          updatedAtMs: Date.now(),
        });
      },
      (err) => {
        setIsLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError('Разрешете достъп до местоположението (GPS), за да ви вижда семейството.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGeoError('Няма GPS сигнал в момента.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 8000,
      },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [enabled]);

  return {
    coords,
    geoError,
    isLocating,
    battery,
    refreshPosition,
  };
}

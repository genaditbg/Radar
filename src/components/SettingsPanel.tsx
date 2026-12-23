import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  LogOut,
  RefreshCw,
  Share2,
  ShieldCheck,
  UserMinus,
} from 'lucide-react';
import { Family, FamilyMember, GeoCoordsState, SCHEMA_LIMITS } from '../types';
import {
  BackgroundTrackerStatus,
  getBackgroundTrackerStatus,
  isNativeBackgroundTrackerAvailable,
  openAppLocationSettings,
  openBatteryOptimizationSettings,
  requestBackgroundLocationPermission,
  requestNotificationPermission,
} from '../services/backgroundTracker';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsPanelProps {
  family: Family | null;
  currentMember: FamilyMember | undefined;
  coords: GeoCoordsState | null;
  geoError: string | null;
  isLocating: boolean;
  onRefreshGps: () => void;
  onToggleSharing: (nextValue: boolean) => Promise<void>;
  onUpdateProfile: (displayName: string) => Promise<void>;
  onLeaveFamily: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  family,
  currentMember,
  coords,
  geoError,
  isLocating,
  onRefreshGps,
  onToggleSharing,
  onUpdateProfile,
  onLeaveFamily,
  onSignOut,
}) => {
  const [nameInput, setNameInput] = useState(currentMember?.displayName || '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [bgStatus, setBgStatus] = useState<BackgroundTrackerStatus | null>(null);
  const isNative = isNativeBackgroundTrackerAvailable();

  const refreshBgStatus = useCallback(async () => {
    if (!isNative) return;
    const next = await getBackgroundTrackerStatus();
    if (next) setBgStatus(next);
  }, [isNative]);

  useEffect(() => {
    if (!isNative) return;
    void refreshBgStatus();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshBgStatus();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isNative, refreshBgStatus, currentMember?.isSharing]);

  useEffect(() => {
    if (currentMember?.displayName) {
      setNameInput(currentMember.displayName);
    }
  }, [currentMember?.displayName]);

  const inviteCode = family?.inviteCode || '';
  const inviteLink =
    typeof window !== 'undefined' && inviteCode
      ? `${window.location.origin}/?join=${encodeURIComponent(inviteCode)}`
      : '';

  const handleCopyCode = async () => {
    if (!inviteCode) return;
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleShareInvite = async () => {
    if (!inviteCode) return;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Семеен Радар — Покана',
          text: `Присъедини се към семейната ни карта „${family?.name || 'Семейство'}“ с код: ${inviteCode}`,
          url: inviteLink,
        });
        return;
      } catch {
        // User cancelled or share failed, fall back to copy
      }
    }
    try {
      await navigator.clipboard.writeText(
        `Код за семейната карта: ${inviteCode}\nЛинк: ${inviteLink}`,
      );
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      await onUpdateProfile(nameInput);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 space-y-6">
      {family && (
        <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-semibold text-slate-500">Семейна група</p>
          <h2 className="mt-0.5 text-base font-bold text-slate-900">{family.name}</h2>
          <p className="mt-2 text-xs text-slate-600 leading-relaxed">
            Изпратете този код или линк на телефоните на близките си, за да виждат позициите си взаимно:
          </p>

          <div className="mt-3 flex items-center gap-2">
            <div className="flex-1 min-h-[44px] flex items-center rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm font-bold tracking-wider text-slate-900">
              {inviteCode}
            </div>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap"
            >
              {copiedCode ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copiedCode ? 'Копирано' : 'Копирай'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleShareInvite()}
            className="mt-2.5 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
          >
            <Share2 className="w-4 h-4" />
            <span>Сподели покана за Android телефон</span>
          </button>
        </section>
      )}

      <section className="space-y-3 border-t border-slate-200 pt-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Споделяне на GPS позиция</h3>
            <p className="text-xs text-slate-600">
              {currentMember?.isSharing
                ? 'Телефонът ви изпраща актуалната си позиция през мобилни данни.'
                : 'Позицията ви временно не се обновява на картата.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={currentMember?.isSharing ?? true}
            onClick={() => void onToggleSharing(!(currentMember?.isSharing ?? true))}
            className={`min-h-[44px] px-4 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              currentMember?.isSharing
                ? 'bg-teal-700 text-white hover:bg-teal-800'
                : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
            }`}
          >
            {currentMember?.isSharing ? 'Включено' : 'Изключено'}
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-600">Текущи GPS координати</span>
            <span className="font-mono text-slate-900">
              {coords ? `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}` : 'Търсене...'}
            </span>
          </div>
          {coords && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Точност на сигнала</span>
              <span className="font-mono text-slate-900">±{Math.round(coords.accuracy)} м</span>
            </div>
          )}
          {geoError && <p className="text-red-600 font-medium">{geoError}</p>}
          <button
            type="button"
            onClick={onRefreshGps}
            disabled={isLocating}
            className="mt-1 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${isLocating ? 'animate-spin' : ''}`} />
            <span>{isLocating ? 'Определяне на GPS...' : 'Обнови GPS позицията сега'}</span>
          </button>
        </div>
      </section>

      <section className="space-y-3 border-t border-slate-200 pt-5">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Работа на заден фон и автостарт</h3>
          <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
            {isNative
              ? 'Поддържа позицията активна дори когато приложението е затворено и се стартира автоматично след рестарт на телефона.'
              : 'Постоянното проследяване на заден фон и автоматичният старт работят в инсталираното Android APK приложение.'}
          </p>
        </div>

        {isNative && bgStatus && (
          <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 text-xs">
            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {bgStatus.running ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span className="font-semibold text-slate-800">
                  {bgStatus.running ? 'Фоновата услуга е активна' : 'Фоновата услуга е спряна'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void refreshBgStatus()}
                className="min-h-[36px] px-2.5 rounded-lg text-teal-700 font-semibold hover:bg-teal-50 shrink-0"
              >
                Провери
              </button>
            </div>

            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {bgStatus.hasBackgroundLocation ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span className="text-slate-700">
                  Локация „Винаги“ ({bgStatus.hasBackgroundLocation ? 'разрешено' : 'изисква се'})
                </span>
              </div>
              {!bgStatus.hasBackgroundLocation && (
                <button
                  type="button"
                  onClick={async () => {
                    await requestBackgroundLocationPermission();
                    setTimeout(() => void refreshBgStatus(), 600);
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-teal-700 text-white font-semibold hover:bg-teal-800 whitespace-nowrap shrink-0"
                >
                  Разреши
                </button>
              )}
            </div>

            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {bgStatus.ignoringBatteryOptimizations ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span className="text-slate-700">
                  Без пестене на батерия ({bgStatus.ignoringBatteryOptimizations ? 'готово' : 'препоръчително'})
                </span>
              </div>
              {!bgStatus.ignoringBatteryOptimizations && (
                <button
                  type="button"
                  onClick={async () => {
                    await openBatteryOptimizationSettings();
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-teal-700 text-white font-semibold hover:bg-teal-800 whitespace-nowrap shrink-0"
                >
                  Изключи
                </button>
              )}
            </div>

            {!bgStatus.hasNotificationPermission && (
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="text-slate-700">Известия за активна услуга</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await requestNotificationPermission();
                    setTimeout(() => void refreshBgStatus(), 600);
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-teal-700 text-white font-semibold hover:bg-teal-800 whitespace-nowrap shrink-0"
                >
                  Разреши
                </button>
              </div>
            )}

            <div className="p-3.5 bg-slate-50/70 space-y-2">
              <p className="text-[11px] text-slate-600 leading-relaxed">
                За телефони Xiaomi, Samsung, Huawei и Oppo отворете системните настройки и изберете локация „Разреши винаги“ и „Автостарт“, за да не заспива приложението.
              </p>
              <button
                type="button"
                onClick={() => void openAppLocationSettings()}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Отвори настройки на приложението
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="border-t border-slate-200 pt-5">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Моето име на картата</h3>
        <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Име</label>
            <input
              type="text"
              required
              maxLength={SCHEMA_LIMITS.MAX_DISPLAY_NAME}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[44px] rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
          >
            {saving ? 'Запазване...' : savedNotice ? 'Запазено' : 'Запази името'}
          </button>
        </form>
      </section>

      <section className="border-t border-slate-200 pt-5 space-y-2.5">
        <div className="flex items-center gap-2 text-xs text-slate-600 mb-2">
          <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
          <span>Инсталирайте на началния екран на Android за бърз достъп.</span>
        </div>
        <div className="flex flex-col gap-2">
          <PWAInstallButton />

          {!confirmLeave ? (
            <button
              type="button"
              onClick={() => setConfirmLeave(true)}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <UserMinus className="w-4 h-4" />
              <span>Напусни семейната група</span>
            </button>
          ) : (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-2">
              <p className="text-xs font-semibold text-red-800">
                Сигурни ли сте, че искате да напуснете тази семейна група?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void onLeaveFamily()}
                  className="flex-1 min-h-[44px] rounded-xl bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Да, напусни
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmLeave(false)}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  Отказ
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="w-4 h-4" />
            <span>Изход от профила</span>
          </button>
        </div>
      </section>
    </div>
  );
};

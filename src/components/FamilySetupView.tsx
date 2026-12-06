import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { LogOut, Plus, UserPlus } from 'lucide-react';
import { BatteryState, GeoCoordsState, SCHEMA_LIMITS } from '../types';
import { createFamilyCircle, joinFamilyCircle, normalizeFamilyCode } from '../services/familyService';
import { PWAInstallButton } from './PWAInstallButton';

interface FamilySetupViewProps {
  user: User;
  initialInviteCode: string;
  coords: GeoCoordsState | null;
  battery: BatteryState;
  onFamilyReady: (familyId: string) => void;
  onSignOut: () => Promise<void>;
}

export const FamilySetupView: React.FC<FamilySetupViewProps> = ({
  user,
  initialInviteCode,
  coords,
  battery,
  onFamilyReady,
  onSignOut,
}) => {
  const [mode, setMode] = useState<'join' | 'create'>(initialInviteCode ? 'join' : 'create');
  const [familyName, setFamilyName] = useState('Моето семейство');
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [displayName, setDisplayName] = useState(
    user.displayName?.slice(0, SCHEMA_LIMITS.MAX_DISPLAY_NAME) || 'Член',
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'create') {
        const fid = await createFamilyCircle({
          user,
          familyName,
          displayName,
          coords,
          battery,
        });
        onFamilyReady(fid);
      } else {
        const fid = await joinFamilyCircle({
          user,
          inviteCode,
          displayName,
          coords,
          battery,
        });
        onFamilyReady(fid);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Неуспешно свързване със семейната група. Опитайте отново.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
          <span className="text-lg font-bold text-slate-900 whitespace-nowrap shrink-0">
            Семеен Радар
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>Изход</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 shadow-sm">
          <h1 className="text-2xl font-bold text-slate-900">Настройка на семейството</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Създайте нова семейна група или въведете кода от телефона на близък човек.
          </p>

          <div className="mt-6 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setError(null);
              }}
              className={`min-h-[44px] flex items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'create'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>Създай група</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('join');
                setError(null);
              }}
              className={`min-h-[44px] flex items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'join'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>Влез с код</span>
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            {mode === 'create' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Име на семейството
                </label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.MAX_FAMILY_NAME}
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  placeholder="Напр. Семейство Иванови"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Семеен код за присъединяване
                </label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.MAX_FAMILY_ID}
                  value={inviteCode}
                  onChange={(e) => setInviteCode(normalizeFamilyCode(e.target.value))}
                  placeholder="Напр. FAM-8K3P9W"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono uppercase tracking-wider text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Вашето име на картата
              </label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.MAX_DISPLAY_NAME}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Напр. Георги"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors"
            >
              {submitting
                ? 'Записване...'
                : mode === 'create'
                  ? 'Създай семейна карта'
                  : 'Присъедини се към семейството'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};

import React, { useState } from 'react';
import { MapPin, Smartphone, Users } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface OnboardingAuthProps {
  onSignIn: () => Promise<void>;
  inviteCodeFromUrl: string;
  externalError?: string | null;
}

export const OnboardingAuth: React.FC<OnboardingAuthProps> = ({
  onSignIn,
  inviteCodeFromUrl,
  externalError,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const displayError = error || externalError || null;

  const handleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      await onSignIn();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Неуспешен вход с Google. Проверете връзката и опитайте отново.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Семеен Радар
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton compact />
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <section className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs font-semibold text-teal-700 tracking-wide">
              Android PWA · Свободна карта OpenStreetMap · Мобилни данни
            </p>
            <h1 className="mt-3 text-3xl sm:text-4xl lg:text-5xl font-bold text-slate-900 tracking-tight leading-[1.15] [text-wrap:balance]">
              Споделяйте местоположението на семейството си в реално време
            </h1>
            <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-xl">
              Виждайте къде се намират телефоните на близките ви върху безплатна карта без такси и абонаменти.
            </p>

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-200 pt-6">
              <div>
                <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
                  <MapPin className="w-5 h-5" />
                </div>
                <h2 className="mt-3 text-sm font-bold text-slate-900">Свободна карта</h2>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  OpenStreetMap и релефни карти с точна GPS позиция и маршрут до всеки член.
                </p>
              </div>
              <div>
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
                <h2 className="mt-3 text-sm font-bold text-slate-900">Само с имена и код</h2>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Влизате в семейната група с общ код и виждате имената и батерията на телефоните.
                </p>
              </div>
              <div>
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h2 className="mt-3 text-sm font-bold text-slate-900">Готово за Android</h2>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Инсталира се директно на началния екран и работи икономично през мобилни данни.
                </p>
              </div>
            </div>
          </section>

          <section className="lg:col-span-5 flex items-center">
            <div className="w-full rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-teal-700 text-white flex items-center justify-center mb-5">
                <Users className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">
                Вход в семейната карта
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Влезте с вашия Google профил (който вече е на Android телефона ви), за да създадете семейна група или да се присъедините с код.
              </p>

              {inviteCodeFromUrl && (
                <div className="mt-4 rounded-xl bg-teal-50 border border-teal-200 p-3.5">
                  <p className="text-xs font-semibold text-teal-800">
                    Покана за семейство · Код: <span className="font-mono">{inviteCodeFromUrl}</span>
                  </p>
                  <p className="mt-1 text-xs text-teal-700">
                    След вход ще се присъедините директно към семейната група.
                  </p>
                </div>
              )}

              {displayError && (
                <div className="mt-4 rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-medium text-red-700 break-words">
                  {displayError}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleLogin()}
                disabled={loading}
                className="mt-6 w-full min-h-[48px] flex items-center justify-center gap-3 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.49 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.91 6.16-4.91z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.7 2.87c2.16-2 3.72-4.94 3.72-8.69z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c3.24 0 5.95-1.08 7.93-2.91l-3.7-2.87c-1.08.72-2.45 1.16-4.23 1.16-2.86 0-5.29-2.31-6.16-4.91l-3.66 2.84C3.99 20.53 7.7 23 12 23z"
                  />
                </svg>
                <span>{loading ? 'Свързване...' : 'Вход с Google акаунт'}</span>
              </button>

              <p className="mt-4 text-xs text-slate-500 text-center">
                Местоположението ви се вижда единствено от членовете на вашето семейство.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};

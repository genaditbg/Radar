import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          compact
            ? 'min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0'
            : 'min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Инсталирай на Android</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={
          compact
            ? 'min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0'
            : 'min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Smartphone className="w-4 h-4 shrink-0 text-teal-700" />
        <span>{isIOS ? 'Инсталирай на iPhone' : 'Добави на телефона'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-lg font-bold text-slate-900">
                Инсталиране на телефона
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Затвори"
                className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {isIOS ? (
              <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal pl-5">
                <li>Натиснете бутона <strong>Споделяне (Share)</strong> в долната лента на Safari.</li>
                <li>Превъртете надолу и изберете <strong>Добавяне към начален екран</strong>.</li>
              </ol>
            ) : (
              <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal pl-5">
                <li>Отворете приложението в <strong>Google Chrome</strong> на вашия Android телефон.</li>
                <li>Натиснете менюто с трите точки (<strong>⋮</strong>) горе вдясно.</li>
                <li>Изберете <strong>Инсталиране на приложението</strong> или <strong>Добавяне към началния екран</strong>.</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
            >
              Разбрах
            </button>
          </div>
        </div>
      )}
    </>
  );
};

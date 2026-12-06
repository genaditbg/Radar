import React from 'react';
import { Battery, BatteryCharging, MapPin, Navigation } from 'lucide-react';
import { FamilyMember } from '../types';
import { formatRelativeTimeBg } from '../utils/geo';

interface FamilyMembersListProps {
  members: FamilyMember[];
  currentUid: string;
  selectedMemberUid: string | null;
  onSelectMember: (uid: string) => void;
}

export const FamilyMembersList: React.FC<FamilyMembersListProps> = ({
  members,
  currentUid,
  selectedMemberUid,
  onSelectMember,
}) => {
  if (members.length === 0) {
    return (
      <div className="p-6 text-center text-sm text-slate-500">
        Все още няма други членове в семейството. Споделете семейния код, за да се включат.
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-100">
      {members.map((member) => {
        const isMe = member.uid === currentUid;
        const isSelected = member.uid === selectedMemberUid;
        const lastSeenMs = member.lastSeenAt?.toMillis?.() ?? Date.now();

        return (
          <div
            key={member.uid}
            className={`p-4 transition-colors ${
              isSelected ? 'bg-teal-50/70' : 'bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => onSelectMember(member.uid)}
                className="flex-1 min-w-0 text-left flex items-start gap-3"
              >
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0 shadow-xs"
                  style={{ backgroundColor: member.avatarColor }}
                >
                  {member.displayName.slice(0, 2).toUpperCase()}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {member.displayName} {isMe ? '(Аз)' : ''}
                    </p>
                    <span className="text-xs font-mono text-slate-500 shrink-0">
                      {formatRelativeTimeBg(lastSeenMs)}
                    </span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                    <span>{member.isSharing ? 'Споделя позиция' : 'Споделянето е спряно'}</span>
                    {member.batteryLevel >= 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          {member.isCharging ? (
                            <BatteryCharging className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Battery
                              className={`w-3.5 h-3.5 ${
                                member.batteryLevel <= 20 ? 'text-red-600' : 'text-slate-500'
                              }`}
                            />
                          )}
                          {member.batteryLevel}%
                        </span>
                      </>
                    )}
                    {member.speed > 2 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{Math.round(member.speed)} км/ч</span>
                      </>
                    )}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onSelectMember(member.uid)}
                  title="Покажи на картата"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                >
                  <MapPin className="w-4 h-4 text-teal-700" />
                </button>
                <a
                  href={`https://www.openstreetmap.org/directions?to=${member.lat},${member.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Отвори маршрут"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                >
                  <Navigation className="w-4 h-4 text-slate-700" />
                </a>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

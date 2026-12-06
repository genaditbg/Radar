import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Crosshair, Layers, Users } from 'lucide-react';
import { FamilyMember, GeoCoordsState, MapLayerId } from '../types';
import { formatRelativeTimeBg } from '../utils/geo';

interface FamilyMapProps {
  members: FamilyMember[];
  currentUid: string;
  myCoords: GeoCoordsState | null;
  selectedMemberUid: string | null;
  focusRequestCounter: number;
  mapLayer: MapLayerId;
  onChangeLayer: (layer: MapLayerId) => void;
  onSelectMember: (uid: string) => void;
}

const TILE_LAYERS: Record<
  MapLayerId,
  { label: string; url: string; attribution: string; maxZoom: number }
> = {
  osm: {
    label: 'OpenStreetMap',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  carto: {
    label: 'Светла карта',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 19,
  },
  topo: {
    label: 'Релеф',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap, SRTM &copy; OpenTopoMap',
    maxZoom: 17,
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function buildMarkerElement(member: FamilyMember, isMe: boolean, isSelected: boolean): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'relative flex flex-col items-center';
  wrapper.style.width = '120px';
  wrapper.style.transform = 'translate(-50%, -88%)';

  const circle = document.createElement('div');
  const sizeClass = isSelected ? 'w-12 h-12 text-sm' : 'w-10 h-10 text-xs';
  circle.className = `${sizeClass} relative z-10 rounded-full flex items-center justify-center font-bold text-white shadow-md border-2 border-white transition-transform`;
  circle.style.backgroundColor = member.avatarColor;
  if (isSelected) {
    circle.style.boxShadow = '0 0 0 3px rgba(15, 118, 110, 0.35), 0 8px 16px rgba(15, 23, 42, 0.25)';
  }
  circle.textContent = getInitials(member.displayName);
  wrapper.appendChild(circle);

  const label = document.createElement('div');
  label.className =
    'mt-1 px-2 py-0.5 rounded-md bg-white/95 text-slate-900 border border-slate-200 text-[11px] font-semibold shadow-sm whitespace-nowrap max-w-[120px] truncate';
  label.textContent = isMe ? `${member.displayName} (Аз)` : member.displayName;
  wrapper.appendChild(label);

  return wrapper;
}

function buildPopupElement(member: FamilyMember, isMe: boolean): HTMLElement {
  const box = document.createElement('div');
  box.className = 'min-w-[200px] text-slate-900';

  const title = document.createElement('div');
  title.className = 'font-bold text-sm';
  title.textContent = isMe ? `${member.displayName} (Вашият телефон)` : member.displayName;
  box.appendChild(title);

  const meta = document.createElement('div');
  meta.className = 'text-xs text-slate-600 mt-0.5';
  const lastSeenMs = member.lastSeenAt?.toMillis?.() ?? Date.now();
  const batteryText = member.batteryLevel >= 0 ? ` · Батерия ${member.batteryLevel}%` : '';
  meta.textContent = `${formatRelativeTimeBg(lastSeenMs)}${batteryText}`;
  box.appendChild(meta);

  const coords = document.createElement('div');
  coords.className = 'mt-2 text-[11px] font-mono text-slate-500';
  coords.textContent = `${member.lat.toFixed(5)}, ${member.lng.toFixed(5)} (±${Math.round(member.accuracy)} м)`;
  box.appendChild(coords);

  const navLink = document.createElement('a');
  navLink.href = `https://www.openstreetmap.org/directions?to=${member.lat},${member.lng}`;
  navLink.target = '_blank';
  navLink.rel = 'noopener noreferrer';
  navLink.className =
    'mt-2.5 inline-flex w-full items-center justify-center rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white no-underline hover:bg-teal-800';
  navLink.textContent = 'Маршрут на картата';
  box.appendChild(navLink);

  return box;
}

export const FamilyMap: React.FC<FamilyMapProps> = ({
  members,
  currentUid,
  myCoords,
  selectedMemberUid,
  focusRequestCounter,
  mapLayer,
  onChangeLayer,
  onSelectMember,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const circlesRef = useRef<Map<string, L.Circle>>(new Map());
  const hasInitialFitRef = useRef<boolean>(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] = myCoords
      ? [myCoords.lat, myCoords.lng]
      : [42.6977, 23.3219];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 14,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'topright' }).addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersRef.current.clear();
      circlesRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_LAYERS[mapLayer];
    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    });
    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [mapLayer]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeUids = new Set<string>();
    const boundsPoints: [number, number][] = [];

    members.forEach((member) => {
      if (!member.isSharing && member.uid !== currentUid) {
        return;
      }
      if (!Number.isFinite(member.lat) || !Number.isFinite(member.lng)) return;

      activeUids.add(member.uid);
      boundsPoints.push([member.lat, member.lng]);

      const isMe = member.uid === currentUid;
      const isSelected = member.uid === selectedMemberUid;
      const iconHtml = buildMarkerElement(member, isMe, isSelected);
      const divIcon = L.divIcon({
        html: iconHtml,
        className: 'family-marker-icon',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const existingMarker = markersRef.current.get(member.uid);
      if (existingMarker) {
        existingMarker.setLatLng([member.lat, member.lng]);
        existingMarker.setIcon(divIcon);
        existingMarker.setZIndexOffset(isSelected ? 500 : 100);
        existingMarker.setPopupContent(buildPopupElement(member, isMe));
      } else {
        const marker = L.marker([member.lat, member.lng], {
          icon: divIcon,
          zIndexOffset: isSelected ? 500 : 100,
        })
          .bindPopup(buildPopupElement(member, isMe), { offset: [0, -34] })
          .on('click', () => onSelectMember(member.uid));
        marker.addTo(map);
        markersRef.current.set(member.uid, marker);
      }

      const existingCircle = circlesRef.current.get(member.uid);
      const circleColor = member.avatarColor;
      const radius = Math.min(800, Math.max(15, member.accuracy || 25));

      if (existingCircle) {
        existingCircle.setLatLng([member.lat, member.lng]);
        existingCircle.setRadius(radius);
        existingCircle.setStyle({
          color: circleColor,
          fillColor: circleColor,
          fillOpacity: 0.08,
          weight: 1,
        });
      } else {
        const circle = L.circle([member.lat, member.lng], {
          radius,
          color: circleColor,
          fillColor: circleColor,
          fillOpacity: 0.08,
          weight: 1,
        }).addTo(map);
        circlesRef.current.set(member.uid, circle);
      }
    });

    markersRef.current.forEach((marker, uid) => {
      if (!activeUids.has(uid)) {
        map.removeLayer(marker);
        markersRef.current.delete(uid);
      }
    });
    circlesRef.current.forEach((circle, uid) => {
      if (!activeUids.has(uid)) {
        map.removeLayer(circle);
        circlesRef.current.delete(uid);
      }
    });

    if (!hasInitialFitRef.current && boundsPoints.length > 0) {
      hasInitialFitRef.current = true;
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 15);
      } else {
        map.fitBounds(boundsPoints, { padding: [60, 60], maxZoom: 16 });
      }
    }
  }, [members, currentUid, selectedMemberUid, onSelectMember]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedMemberUid || focusRequestCounter === 0) return;
    const target = members.find((m) => m.uid === selectedMemberUid);
    if (target) {
      map.flyTo([target.lat, target.lng], 16, { duration: 0.65 });
      const marker = markersRef.current.get(target.uid);
      marker?.openPopup();
    }
  }, [focusRequestCounter, selectedMemberUid, members]);

  const handleCenterMe = () => {
    const map = mapRef.current;
    if (!map) return;
    const me = members.find((m) => m.uid === currentUid);
    const lat = myCoords?.lat ?? me?.lat;
    const lng = myCoords?.lng ?? me?.lng;
    if (lat !== undefined && lng !== undefined) {
      map.flyTo([lat, lng], 16, { duration: 0.6 });
    }
  };

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map) return;
    const pts: [number, number][] = members
      .filter((m) => m.isSharing || m.uid === currentUid)
      .map((m) => [m.lat, m.lng]);
    if (pts.length === 1) {
      map.flyTo(pts[0], 15, { duration: 0.6 });
    } else if (pts.length > 1) {
      map.fitBounds(pts, { padding: [64, 64], maxZoom: 16 });
    }
  };

  const cycleLayer = () => {
    const order: MapLayerId[] = ['osm', 'carto', 'topo'];
    const next = order[(order.indexOf(mapLayer) + 1) % order.length];
    onChangeLayer(next);
  };

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />

      <div className="absolute top-3 left-3 z-[400] flex items-center gap-2">
        <button
          type="button"
          onClick={cycleLayer}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-white/95 backdrop-blur-md border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-sm hover:bg-white transition-colors whitespace-nowrap shrink-0"
        >
          <Layers className="w-4 h-4 text-teal-700 shrink-0" />
          <span>Карта: {TILE_LAYERS[mapLayer].label}</span>
        </button>
      </div>

      <div className="absolute bottom-4 right-3 z-[400] flex flex-col gap-2">
        <button
          type="button"
          onClick={handleFitAll}
          title="Покажи цялото семейство"
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-white/95 backdrop-blur-md border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-sm hover:bg-white transition-colors whitespace-nowrap"
        >
          <Users className="w-4 h-4 text-teal-700 shrink-0" />
          <span className="hidden sm:inline">Всички</span>
        </button>
        <button
          type="button"
          onClick={handleCenterMe}
          title="Моята позиция"
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-white/95 backdrop-blur-md border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-sm hover:bg-white transition-colors whitespace-nowrap"
        >
          <Crosshair className="w-4 h-4 text-teal-700 shrink-0" />
          <span className="hidden sm:inline">Аз</span>
        </button>
      </div>
    </div>
  );
};

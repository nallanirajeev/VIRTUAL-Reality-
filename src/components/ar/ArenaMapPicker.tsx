'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin, Moon, Search, Sun } from 'lucide-react';
import { DEFAULT_ARENA_RADIUS_METERS } from '@/constants/game';

interface ArenaMapPickerProps {
  centerLat: number;
  centerLng: number;
  radiusMeters: number;
  onChangeLocation: (lat: number, lng: number) => void;
  onChangeRadius: (radiusMeters: number) => void;
}

export function ArenaMapPicker({
  centerLat,
  centerLng,
  radiusMeters,
  onChangeLocation,
  onChangeRadius,
}: ArenaMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const outerCircleRef = useRef<L.Circle | null>(null);
  const stage2CircleRef = useRef<L.Circle | null>(null);
  const stage3CircleRef = useRef<L.Circle | null>(null);

  const [darkTiles, setDarkTiles] = useState(true);
  const [locating, setLocating] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [centerLat, centerLng],
      zoom: 17,
      zoomControl: true,
    });

    // 100% public OpenStreetMap tile server (zero API keys required)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const outer = L.circle([centerLat, centerLng], {
      radius: radiusMeters,
      color: '#22d3ee',
      weight: 2,
      fillColor: '#22d3ee',
      fillOpacity: 0.1,
    }).addTo(map);

    const s2 = L.circle([centerLat, centerLng], {
      radius: Math.max(8, radiusMeters * 0.55),
      color: '#f59e0b',
      weight: 1.5,
      dashArray: '6 5',
      fillOpacity: 0.04,
    }).addTo(map);

    const s3 = L.circle([centerLat, centerLng], {
      radius: Math.max(8, radiusMeters * 0.22),
      color: '#f43f5e',
      weight: 1.5,
      dashArray: '4 4',
      fillOpacity: 0.06,
    }).addTo(map);

    const pin = L.circleMarker([centerLat, centerLng], {
      radius: 7,
      color: '#ffffff',
      weight: 2,
      fillColor: '#22d3ee',
      fillOpacity: 1,
    }).addTo(map);

    map.on('click', (ev: L.LeafletMouseEvent) => {
      onChangeLocation(
        Number(ev.latlng.lat.toFixed(6)),
        Number(ev.latlng.lng.toFixed(6))
      );
    });

    mapRef.current = map;
    outerCircleRef.current = outer;
    stage2CircleRef.current = s2;
    stage3CircleRef.current = s3;
    markerRef.current = pin;

    // Auto-center on host GPS when opening Create Room
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          onChangeLocation(
            Number(pos.coords.latitude.toFixed(6)),
            Number(pos.coords.longitude.toFixed(6))
          );
        },
        () => {},
        { enableHighAccuracy: true, timeout: 6000 }
      );
    }

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const latLng: [number, number] = [centerLat, centerLng];
    markerRef.current?.setLatLng(latLng);
    outerCircleRef.current?.setLatLng(latLng).setRadius(radiusMeters);
    stage2CircleRef.current
      ?.setLatLng(latLng)
      .setRadius(Math.max(8, radiusMeters * 0.55));
    stage3CircleRef.current
      ?.setLatLng(latLng)
      .setRadius(Math.max(8, radiusMeters * 0.22));
    map.panTo(latLng, { animate: true });
  }, [centerLat, centerLng, radiusMeters]);

  function handleUseCurrentGps() {
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError('Geolocation is unsupported here. Search a place or tap the map.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChangeLocation(
          Number(pos.coords.latitude.toFixed(6)),
          Number(pos.coords.longitude.toFixed(6))
        );
        setLocating(false);
      },
      (err) => {
        setGpsError(
          `GPS unavailable (${err.message}). Search a park/address or tap the map.`
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function handlePlaceSearch() {
    const q = searchQuery.trim();
    if (!q) return;
    setGpsError(null);
    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          q
        )}`
      );
      const data = (await res.json()) as Array<{ lat?: string; lon?: string }>;
      const match = data[0];
      if (!match?.lat || !match.lon) {
        setGpsError('Place not found on OpenStreetMap. Try a broader park or city name.');
        return;
      }
      onChangeLocation(Number(Number(match.lat).toFixed(6)), Number(Number(match.lon).toFixed(6)));
    } catch {
      setGpsError('Unable to reach OpenStreetMap search.');
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-cyan-500/30 bg-slate-950/75 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
          <MapPin className="h-4 w-4" />
          OpenStreetMap Outdoor Play Zone (Zero API Key)
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setDarkTiles((d) => !d)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400"
          >
            {darkTiles ? (
              <Sun className="h-3.5 w-3.5 text-amber-300" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-cyan-300" />
            )}
            {darkTiles ? 'Standard Map' : 'Dark Tactical'}
          </button>
          <button
            type="button"
            onClick={handleUseCurrentGps}
            disabled={locating}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-400/20 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/30 disabled:opacity-50"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            {locating ? 'Locating...' : 'My GPS'}
          </button>
        </div>
      </div>

      {/* Public OpenStreetMap Place Search */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handlePlaceSearch();
              }
            }}
            placeholder="Search park, campus, or street on OpenStreetMap..."
            className="w-full rounded-xl border border-slate-700 bg-slate-900/90 py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={handlePlaceSearch}
          disabled={searching}
          className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:border-cyan-400 disabled:opacity-50"
        >
          {searching ? '...' : 'Find'}
        </button>
      </div>

      {gpsError ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
          {gpsError}
        </p>
      ) : null}

      <div
        ref={containerRef}
        className={`h-64 w-full overflow-hidden rounded-xl border border-slate-800 ${
          darkTiles ? 'osm-dark-tiles' : ''
        }`}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <span>Tap map to move zone center • Radius:</span>
          <strong className="text-cyan-300">{radiusMeters}m</strong>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[40, DEFAULT_ARENA_RADIUS_METERS, 150, 300].map((r) => (
            <button
              type="button"
              key={r}
              onClick={() => onChangeRadius(r)}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                radiusMeters === r
                  ? 'bg-cyan-400 text-slate-950'
                  : 'border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
              }`}
            >
              {r}m
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" /> Stage 1: {radiusMeters}m
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Stage 2:{' '}
          {Math.round(Math.max(8, radiusMeters * 0.55))}m
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Stage 3 Final:{' '}
          {Math.round(Math.max(8, radiusMeters * 0.22))}m
        </span>
      </div>
    </div>
  );
}

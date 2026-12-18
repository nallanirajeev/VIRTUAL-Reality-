'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin, Satellite } from 'lucide-react';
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
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const outerCircleRef = useRef<L.Circle | null>(null);
  const stage2CircleRef = useRef<L.Circle | null>(null);
  const stage3CircleRef = useRef<L.Circle | null>(null);

  const [satellite, setSatellite] = useState(false);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [centerLat, centerLng],
      zoom: 17,
      zoomControl: true,
    });

    const layer = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      {
        attribution: '&copy; OpenStreetMap &copy; CARTO',
        maxZoom: 20,
      }
    ).addTo(map);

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
    tileLayerRef.current = layer;
    outerCircleRef.current = outer;
    stage2CircleRef.current = s2;
    stage3CircleRef.current = s3;
    markerRef.current = pin;

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync map layers when lat/lng or radius changes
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

  // Switch between Dark Tactical Streets & Satellite Imagery
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const url = satellite
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
      : 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
    tileLayerRef.current = L.tileLayer(url, {
      attribution: satellite ? '&copy; Esri Satellite' : '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 20,
    }).addTo(map);
  }, [satellite]);

  function handleUseCurrentGps() {
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError('Geolocation is unsupported in this browser. Tap the map to drop pin.');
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
          `GPS unavailable (${err.message}). Tap anywhere on the map to set the outdoor play zone.`
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-cyan-500/30 bg-slate-950/75 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
          <MapPin className="h-4 w-4" />
          Real-World Outdoor Play Area & Safe Zone
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSatellite((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400"
          >
            <Satellite className="h-3.5 w-3.5 text-cyan-400" />
            {satellite ? 'Street Map' : 'Satellite'}
          </button>
          <button
            type="button"
            onClick={handleUseCurrentGps}
            disabled={locating}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400/20 border border-cyan-400/40 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/30 disabled:opacity-50"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            {locating ? 'Locating...' : 'Center on My GPS'}
          </button>
        </div>
      </div>

      {gpsError ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
          {gpsError}
        </p>
      ) : null}

      <div
        ref={containerRef}
        className="h-64 w-full overflow-hidden rounded-xl border border-slate-800"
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

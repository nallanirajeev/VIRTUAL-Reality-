'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { TEAM_COLORS } from '@/constants/game';
import { localMetersToGeo } from '@/features/ar-engine/geo';
import type { ComputedZoneState, MatchPlayerState } from '@/types/game';

interface TacticalRealMapProps {
  centerLat: number;
  centerLng: number;
  arenaRadiusMeters: number;
  zoneState: ComputedZoneState;
  myUserId: string;
  myTeamNumber: number;
  isTeamMode: boolean;
  myLat: number | null;
  myLng: number | null;
  players: MatchPlayerState[];
  expanded: boolean;
}

export function TacticalRealMap({
  centerLat,
  centerLng,
  arenaRadiusMeters,
  zoneState,
  myUserId,
  myTeamNumber,
  isTeamMode,
  myLat,
  myLng,
  players,
  expanded,
}: TacticalRealMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const outerRef = useRef<L.Circle | null>(null);
  const currentZoneRef = useRef<L.Circle | null>(null);
  const nextZoneRef = useRef<L.Circle | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [myLat ?? centerLat, myLng ?? centerLng],
      zoom: expanded ? 17 : 16,
      zoomControl: expanded,
      attributionControl: false,
      dragging: expanded,
      scrollWheelZoom: expanded,
      touchZoom: expanded,
    });

    // 100% public OpenStreetMap tile server (zero API keys required)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    outerRef.current = L.circle([centerLat, centerLng], {
      radius: arenaRadiusMeters,
      color: '#475569',
      weight: 1.5,
      dashArray: '4 4',
      fillOpacity: 0.03,
    }).addTo(map);

    currentZoneRef.current = L.circle([centerLat, centerLng], {
      radius: zoneState.currentRadiusMeters,
      color: '#22d3ee',
      weight: 2,
      fillColor: '#22d3ee',
      fillOpacity: 0.12,
    }).addTo(map);

    nextZoneRef.current = L.circle([centerLat, centerLng], {
      radius: zoneState.nextRadiusMeters,
      color: '#f8fafc',
      weight: 1.5,
      dashArray: '5 5',
      fillOpacity: 0,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    map.invalidateSize();
    const curGeo =
      zoneState.currentCenterGeo ??
      localMetersToGeo(
        zoneState.currentCenter.x,
        zoneState.currentCenter.z,
        centerLat,
        centerLng
      );
    const nextGeo =
      zoneState.nextCenterGeo ??
      localMetersToGeo(
        zoneState.nextCenter.x,
        zoneState.nextCenter.z,
        centerLat,
        centerLng
      );

    currentZoneRef.current
      ?.setLatLng([curGeo.lat, curGeo.lng])
      .setRadius(zoneState.currentRadiusMeters)
      .setStyle({
        color: zoneState.phase === 'shrinking' ? '#f59e0b' : '#22d3ee',
        fillColor: zoneState.phase === 'shrinking' ? '#f59e0b' : '#22d3ee',
      });

    if (nextZoneRef.current) {
      if (zoneState.phase === 'final') {
        nextZoneRef.current.setStyle({ opacity: 0 });
      } else {
        nextZoneRef.current
          .setLatLng([nextGeo.lat, nextGeo.lng])
          .setRadius(zoneState.nextRadiusMeters)
          .setStyle({ opacity: 0.85 });
      }
    }

    const layer = markersLayerRef.current;
    if (layer) {
      layer.clearLayers();
      for (const p of players) {
        if (!p.isAlive || p.userId === myUserId) continue;
        const isAlly = isTeamMode && p.teamNumber === myTeamNumber;
        if (!isAlly) continue;

        const geo =
          p.lat !== null && p.lng !== null
            ? { lat: p.lat, lng: p.lng }
            : localMetersToGeo(p.posX, p.posZ, centerLat, centerLng);

        L.circleMarker([geo.lat, geo.lng], {
          radius: 5,
          color: '#ffffff',
          weight: 1.5,
          fillColor: TEAM_COLORS[p.teamNumber] ?? '#10b981',
          fillOpacity: 1,
        })
          .bindTooltip(p.displayName, { direction: 'top' })
          .addTo(layer);
      }

      const selfLat = myLat ?? centerLat;
      const selfLng = myLng ?? centerLng;
      L.circleMarker([selfLat, selfLng], {
        radius: 6,
        color: '#22d3ee',
        weight: 2.5,
        fillColor: '#ffffff',
        fillOpacity: 1,
      }).addTo(layer);

      if (!expanded) {
        map.panTo([selfLat, selfLng], { animate: false });
      }
    }
  }, [
    centerLat,
    centerLng,
    zoneState,
    players,
    myUserId,
    myTeamNumber,
    isTeamMode,
    myLat,
    myLng,
    expanded,
  ]);

  return (
    <div
      ref={containerRef}
      className={`osm-dark-tiles ${
        expanded
          ? 'h-[70vh] w-full rounded-2xl border border-cyan-500/40'
          : 'h-28 w-28 rounded-xl border border-cyan-500/40 sm:h-32 sm:w-32'
      }`}
    />
  );
}

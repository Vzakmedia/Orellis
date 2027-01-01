import { useEffect, useRef, useState } from 'react';
import { loadGoogleMaps } from './lib/google-maps';
import { BrowserLink } from './website/PublicWebsiteLink';

export type VisitMapPoint = { lat: number; lng: number };

function validPoint(point?: VisitMapPoint | null): point is VisitMapPoint {
  return Boolean(point && Number.isFinite(point.lat) && Number.isFinite(point.lng) && point.lat >= -90 && point.lat <= 90 && point.lng >= -180 && point.lng <= 180);
}

export function LiveVisitMap({ browserPosition, serviceLocation, accuracy, verified }: {
  browserPosition?: VisitMapPoint | null;
  serviceLocation?: VisitMapPoint | null;
  accuracy?: number | null;
  verified: boolean;
}) {
  const node = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const markers = useRef<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const current = validPoint(browserPosition) ? browserPosition : null;
  const destination = validPoint(serviceLocation) ? serviceLocation : null;

  useEffect(() => {
    if (!current && !destination) return;
    let active = true;
    setLoading(true);
    setError('');
    void loadGoogleMaps().then(async maps => {
      const [mapsLibrary, markerLibrary] = await Promise.all([maps.importLibrary('maps'), maps.importLibrary('marker')]);
      if (!active || !node.current) return;
      const center = current || destination!;
      map.current = new mapsLibrary.Map(node.current, {
        center,
        zoom: current && destination ? 16 : 17,
        mapId: 'DEMO_MAP_ID',
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        gestureHandling: 'cooperative',
      });
      const points = [
        destination && { point: destination, title: 'Authorized service location', color: '#0A2240' },
        current && { point: current, title: 'Browser-reported clock-in position', color: '#C59B27' },
      ].filter(Boolean) as { point: VisitMapPoint; title: string; color: string }[];
      markers.current = points.map(item => {
        const pin = new markerLibrary.PinElement({ background: item.color, borderColor: '#ffffff', glyphColor: '#ffffff' });
        return new markerLibrary.AdvancedMarkerElement({ map: map.current, position: item.point, title: item.title, content: pin.element });
      });
      if (points.length > 1) {
        const bounds = new maps.LatLngBounds();
        points.forEach(item => bounds.extend(item.point));
        map.current.fitBounds(bounds, 48);
      }
      setReady(true);
    }).catch(() => {
      if (active) setError('Google Maps could not load in this build. The recorded coordinates remain available below.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      markers.current.forEach(marker => { marker.map = null; });
      markers.current = [];
      map.current = null;
    };
  }, [current?.lat, current?.lng, destination?.lat, destination?.lng]);

  if (!current && !destination) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"><h2 className="font-serif text-lg font-semibold">Visit location map</h2><p className="mt-2">No authorized service coordinates or browser-reported position are available for this shift. Arrival is not location verified.</p></section>;

  const mapsUrl = current && destination
    ? `https://www.google.com/maps/dir/?api=1&origin=${current.lat},${current.lng}&destination=${destination.lat},${destination.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${(current || destination)!.lat},${(current || destination)!.lng}`;

  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
    <div><h2 className="font-serif text-lg font-semibold">Visit location map</h2><p className="mt-1 text-sm leading-6 text-slate-600">Gold marks the browser-reported position. Navy marks the authorized service location.</p></div>
    {loading && <p role="status" className="text-sm text-slate-600">Loading Google Maps…</p>}
    <div ref={node} aria-label="Google map showing the browser-reported position and authorized service location" className={`h-64 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${error && !ready ? 'hidden' : ''}`} />
    {error && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950">{error}</p>}
    <div className={`rounded-xl p-3 text-sm leading-6 ${verified ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-950'}`}>
      <strong>{verified ? 'Service geofence verified' : 'Location not verified'}</strong>
      {current && <span className="block">Browser-reported position{accuracy != null ? ` · accuracy ±${Math.round(accuracy)} m` : ''}</span>}
      {!current && <span className="block">No browser-reported clock-in coordinates are stored for this visit.</span>}
    </div>
    <BrowserLink href={mapsUrl} className="inline-flex min-h-11 items-center text-sm font-semibold underline decoration-[#C59B27] underline-offset-4">Open coordinates in Google Maps</BrowserLink>
    <p className="text-xs leading-5 text-slate-600">Browser coordinates can be spoofed. Only the server geofence result shown above is treated as the EVV location check.</p>
  </section>;
}

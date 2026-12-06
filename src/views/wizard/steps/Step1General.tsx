import { useEffect, useState } from 'react';
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import type { LatLngExpression } from 'leaflet';
import { ReportType, VoltageLevel, WizardData } from '../../../types';
import { CHILE_REGIONS, COMMUNES_BY_REGION } from '../../../data/chileLocations';
import { formatRut, isValidRut } from '../../../lib/security';
import { INSTALLATION_TYPES, SUPPLY_TYPES, VOLTAGE_LEVELS } from '../constants';
import { FIELD_ERROR_EVENT } from '../helpers';
import { Update, UpdateDetails } from '../types';
import { Card, FieldGroup, SectionHeader, inputClass } from '../ui';
import type { ClientRecord } from '../../../lib/clients';
import { ClientSuggestions, RutKindBadge } from '../../../components/ClientSuggest';
import { CompanyLookupButton } from '../../../components/CompanyLookup';

// ─── Paso 1: Datos generales ────────────────────────────────────────────────

export default function Step1General({ data, update, updateDetails, reportType, offline, clients = [] }: { data: WizardData; update: Update; updateDetails: UpdateDetails; reportType: ReportType; offline: boolean; clients?: ClientRecord[] }) {
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationMessage, setLocationMessage] = useState('');
  const [nameError, setNameError] = useState('');
  // Solo coordenadas numéricas válidas: un valor como "-70,66" daría NaN y Leaflet lanzaría un error que deja la pantalla en blanco.
  const pointLat = Number(String(data.utmY ?? '').replace(',', '.'));
  const pointLng = Number(String(data.utmX ?? '').replace(',', '.'));
  const selectedPoint = data.utmX && data.utmY && Number.isFinite(pointLat) && Number.isFinite(pointLng) ? [pointLat, pointLng] as LatLngExpression : null;
  const rutInvalid = data.clientRut.trim().length > 3 && !isValidRut(data.clientRut);

  useEffect(() => {
    const handler = (e: Event) => setNameError((e as CustomEvent<string>).detail);
    window.addEventListener(FIELD_ERROR_EVENT, handler);
    return () => window.removeEventListener(FIELD_ERROR_EVENT, handler);
  }, []);

  const useGPS = () => {
    if (!navigator.geolocation) { setLocationMessage('Este dispositivo no permite obtener la ubicación.'); return; }
    setLocationLoading(true);
    setLocationMessage('Buscando tu ubicación...');
    navigator.geolocation.getCurrentPosition(
      pos => {
        update({ utmX: pos.coords.longitude.toFixed(6), utmY: pos.coords.latitude.toFixed(6) });
        setLocationLoading(false);
        setLocationMessage(`Ubicación guardada (precisión ±${Math.round(pos.coords.accuracy)} m).`);
      },
      error => {
        setLocationLoading(false);
        setLocationMessage(error.code === error.PERMISSION_DENIED ? 'Permiso de ubicación denegado. Puedes seleccionar el punto en el mapa.' : 'No se pudo obtener la ubicación. Puedes seleccionar el punto en el mapa.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader icon="📋" title="Datos generales" subtitle="Información principal del proyecto y ubicación" />

      <Card>
        <FieldGroup label="Nombre del proyecto *">
          <input
            value={data.projectName}
            onChange={e => { update({ projectName: e.target.value }); setNameError(''); }}
            data-required="true"
            aria-invalid={Boolean(nameError)}
            maxLength={160}
            placeholder="Ej: Casa habitación Brasil 404 — Verificación eléctrica"
            className={`${inputClass} ${nameError ? 'border-danger' : ''}`}
          />
          {nameError && <p className="mt-1 text-xs text-danger">{nameError}</p>}
        </FieldGroup>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <FieldGroup label="Objetivo del informe">
            <textarea value={data.objective} onChange={e => update({ objective: e.target.value })} className={`${inputClass} min-h-28 resize-y`} />
          </FieldGroup>
          <FieldGroup label="Alcance del informe">
            <textarea value={data.scope} onChange={e => update({ scope: e.target.value })} className={`${inputClass} min-h-28 resize-y`} />
          </FieldGroup>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
          <FieldGroup label="Tipo de instalación">
            <select value={data.installationType} onChange={e => update({ installationType: e.target.value })} className={inputClass}>
              {INSTALLATION_TYPES.map(o => <option key={o}>{o}</option>)}
            </select>
          </FieldGroup>
          <FieldGroup label="Nivel de tensión">
            <select value={data.voltageLevel} onChange={e => update({ voltageLevel: e.target.value as VoltageLevel })} className={inputClass}>
              {VOLTAGE_LEVELS.map(level => <option key={level} value={level}>{level}</option>)}
            </select>
          </FieldGroup>
          <FieldGroup label="Fecha de inspección">
            <input type="date" value={data.date} onChange={e => update({ date: e.target.value })} className={inputClass} />
          </FieldGroup>
        </div>
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-4">Cliente</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FieldGroup label="Nombre o razón social">
            <input value={data.client} onChange={e => update({ client: e.target.value })} maxLength={160} placeholder="Empresa o persona" className={inputClass} />
          </FieldGroup>
          <FieldGroup label="RUT cliente">
            <input
              value={data.clientRut}
              onChange={e => update({ clientRut: e.target.value })}
              onBlur={() => data.clientRut && update({ clientRut: formatRut(data.clientRut) })}
              placeholder="76.123.456-7"
              maxLength={12}
              aria-invalid={rutInvalid}
              className={`${inputClass} ${rutInvalid ? 'border-warning' : ''}`}
            />
            {rutInvalid && <p className="mt-1 text-xs text-warning">El dígito verificador no coincide. Revisa el RUT.</p>}
            {!rutInvalid && <p className="mt-1"><RutKindBadge rut={data.clientRut} /></p>}
            <CompanyLookupButton
              rut={data.clientRut}
              onFill={f => update({
                client: f.name || data.client,
                // La obra puede estar en otro lugar que la casa matriz: solo se completa si está vacío.
                ...(!data.address && f.address ? { address: f.address } : {}),
                ...(!data.commune && f.commune ? { commune: f.commune, region: f.region } : {}),
              })}
            />
          </FieldGroup>
        </div>
        <ClientSuggestions
          directory={clients}
          name={data.client}
          rut={data.clientRut}
          onPick={c => update({
            client: c.name,
            clientRut: c.rut,
            // La dirección de la obra solo se completa si aún está vacía: cada obra puede estar en otro lugar.
            ...(!data.address && c.address ? { address: c.address } : {}),
            ...(!data.commune && c.commune ? { commune: c.commune, region: c.region || data.region } : {}),
          })}
        />
      </Card>

      {reportType !== 'imagenes' && (
        <Card>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-4">Empalme y suministro</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FieldGroup label="N° de empalme / cliente distribuidora">
              <input value={data.details.meterNumber ?? ''} onChange={e => updateDetails({ meterNumber: e.target.value })} className={inputClass} />
            </FieldGroup>
            <FieldGroup label="Empresa distribuidora">
              <input value={data.details.distributorCompany ?? ''} onChange={e => updateDetails({ distributorCompany: e.target.value })} list="distribuidoras" placeholder="Ej. CGE, Enel, Chilquinta" className={inputClass} />
              <datalist id="distribuidoras">{['CGE', 'Enel Distribución', 'Chilquinta', 'Frontel', 'Saesa', 'Edelmag', 'Litoral'].map(d => <option key={d} value={d} />)}</datalist>
            </FieldGroup>
            <FieldGroup label="Tipo de empalme">
              <input value={data.details.supplyType ?? ''} onChange={e => updateDetails({ supplyType: e.target.value })} list="tipos-empalme" placeholder="Ej. Monofásico 220 V – 25 A" className={inputClass} />
              <datalist id="tipos-empalme">{SUPPLY_TYPES.map(d => <option key={d} value={d} />)}</datalist>
            </FieldGroup>
            <FieldGroup label="Potencia instalada (kW)">
              <input value={data.details.installedPowerKw ?? ''} onChange={e => updateDetails({ installedPowerKw: e.target.value })} inputMode="decimal" placeholder="Se calcula del cuadro de cargas si lo dejas vacío" className={inputClass} />
            </FieldGroup>
          </div>
        </Card>
      )}

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-4">Ubicación</p>
        <div className="space-y-4">
          <FieldGroup label="Dirección">
            <input value={data.address} onChange={e => update({ address: e.target.value })} placeholder="Calle, número, depto." className={inputClass} />
          </FieldGroup>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FieldGroup label="Región">
              <select value={data.region} onChange={e => update({ region: e.target.value, commune: '' })} className={inputClass}>
                {CHILE_REGIONS.map(r => <option key={r}>{r}</option>)}
              </select>
            </FieldGroup>
            <FieldGroup label="Comuna">
              <select value={data.commune} onChange={e => update({ commune: e.target.value })} className={inputClass}>
                <option value="">Selecciona una comuna</option>
                {data.commune && !COMMUNES_BY_REGION[data.region]?.includes(data.commune) && <option value={data.commune}>{data.commune}</option>}
                {(COMMUNES_BY_REGION[data.region] ?? []).map(commune => <option key={commune} value={commune}>{commune}</option>)}
              </select>
            </FieldGroup>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Ubicación en el mapa</label>
              <button type="button" onClick={useGPS} disabled={locationLoading} className="flex items-center gap-1 text-xs text-primary hover:text-primary-light font-semibold">
                {locationLoading ? 'Buscando ubicación...' : '📍 Usar mi ubicación actual'}
              </button>
            </div>
            <div className="relative z-0 h-52 overflow-hidden rounded-xl border border-slate-200">
              <MapContainer center={selectedPoint ?? [-33.45, -70.66]} zoom={selectedPoint ? 15 : 6} minZoom={4} maxZoom={18} scrollWheelZoom className="h-full w-full">
                <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <MapLocationCenter region={data.region} commune={data.commune} />
                <MapClickHandler onSelect={(lat, lng) => update({ utmX: lng.toFixed(6), utmY: lat.toFixed(6) })} />
                <MapCenter point={selectedPoint} />
                {selectedPoint && <CircleMarker center={selectedPoint} radius={9} pathOptions={{ color: '#0C2D4E', fillColor: '#F59E0B', fillOpacity: 1 }} />}
              </MapContainer>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Haz clic en el mapa para marcar el punto (WGS84).
              {selectedPoint && <span className="ml-1 font-mono text-slate-500">{data.utmY}, {data.utmX}</span>}
            </p>
            {locationMessage && <p className="mt-1 text-xs text-primary">{locationMessage}</p>}
            {offline && <p className="mt-1 text-xs text-warning">Sin conexión: el avance se guarda en este dispositivo y se sincroniza al volver la señal.</p>}
          </div>
        </div>
      </Card>
    </div>
  );
}

function MapClickHandler({ onSelect }: { onSelect: (lat: number, lng: number) => void }) {
  useMapEvents({ click: event => onSelect(event.latlng.lat, event.latlng.lng) });
  return null;
}

function MapCenter({ point }: { point: LatLngExpression | null }) {
  const map = useMap();
  const key = point ? JSON.stringify(point) : '';
  useEffect(() => {
    if (point) map.flyTo(point, Math.max(map.getZoom(), 15), { duration: 0.6 });
  }, [map, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function MapLocationCenter({ region, commune }: { region: string; commune: string }) {
  const map = useMap();
  useEffect(() => {
    if (!commune || !navigator.onLine) return;
    const controller = new AbortController();
    const query = encodeURIComponent(`${commune}, ${region}, Chile`);
    fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=cl&q=${query}`, { headers: { Accept: 'application/json' }, signal: controller.signal })
      .then(response => response.json())
      .then(results => { const place = results[0]; if (place) map.flyTo([Number(place.lat), Number(place.lon)], 12, { duration: 0.8 }); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [commune, region, map]);
  return null;
}

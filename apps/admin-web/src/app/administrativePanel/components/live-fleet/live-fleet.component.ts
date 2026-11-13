import {
  AfterViewInit,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';
import { GtuFleetService } from '../../services/gtu-fleet.service';
import { GtuBusesService } from '../../services/gtu-buses.service';
import { GtuRoutesService } from '../../services/gtu-routes.service';
import { GtuAssignDriverService } from '../../services/gtu-assign-driver.service';
import { GtuUsersService } from '../../services/gtu-users.service';
import { MapRegionService } from '../../services/map-region.service';
import { FleetFreshness, formatAgo, freshnessOf, speedKmh } from '../../services/fleet-status';

interface FleetRow {
  busId: string;
  plate: string;
  routeName: string;
  driverName: string;
  lat: number;
  lng: number;
  speedKmh: number;
  ago: string;
  freshness: FleetFreshness;
}

const TICK_MS = 5_000;

/**
 * RF-ADM-06 (en la página de Inicio): mapa global con la ubicación en tiempo real de todos los vehículos en operación.
 */
@Component({
  selector: 'app-live-fleet',
  host: { class: 'block' },
  templateUrl: './live-fleet.component.html',
})
export class LiveFleetComponent implements AfterViewInit, OnDestroy {
  private readonly fleet = inject(GtuFleetService);
  private readonly busesService = inject(GtuBusesService);
  private readonly routesService = inject(GtuRoutesService);
  private readonly assignService = inject(GtuAssignDriverService);
  private readonly usersService = inject(GtuUsersService);
  private readonly mapRegion = inject(MapRegionService);
  private readonly zone = inject(NgZone);

  readonly mapContainer = viewChild.required<ElementRef<HTMLElement>>('mapContainer');

  /** Reloj para refrescar "hace X s" y el estado de cada bus sin esperar nuevas posiciones. */
  private readonly now = signal(Date.now());
  private tick: ReturnType<typeof setInterval> | null = null;

  readonly loaded = this.fleet.loaded;
  readonly error = this.fleet.error;
  readonly selectedBusId = signal<string | null>(null);

  readonly rows = computed<FleetRow[]>(() => {
    const now = this.now();
    const buses = new Map(this.busesService.buses().map((bus) => [bus.id, bus]));
    const routes = new Map(this.routesService.routes().map((route) => [route.id, route]));
    const users = new Map(this.usersService.users().map((user) => [user.id, user]));
    const assignmentByBus = new Map(this.assignService.assignDrivers().map((a) => [a.busId, a]));

    return this.fleet
      .locations()
      .map((location) => {
        const assignment = assignmentByBus.get(location.busId);
        const routeId = assignment?.routeId || buses.get(location.busId)?.routeId || '';
        const driverId = location.driverId || assignment?.driverId || '';
        return {
          busId: location.busId,
          plate: buses.get(location.busId)?.plate ?? location.busId,
          routeName: routes.get(routeId)?.name ?? 'Sin ruta asignada',
          driverName: users.get(driverId)?.name ?? 'Conductor sin registrar',
          lat: location.lat,
          lng: location.lng,
          speedKmh: speedKmh(location.speedMps),
          ago: formatAgo(location.timestampMs, now),
          freshness: freshnessOf(location.timestampMs, now),
        };
      })
      .sort((a, b) => a.plate.localeCompare(b.plate));
  });

  readonly freshCount = computed(() => this.rows().filter((row) => row.freshness === 'fresh').length);

  private map: L.Map | null = null;
  private readonly markers = new Map<string, L.Marker>();
  private readonly pathsLayer = L.layerGroup();
  private fittedOnce = false;

  constructor() {
    this.fleet.start();

    effect(() => {
      const rows = this.rows();
      this.syncMarkers(rows);
    });

    // Trazado de las rutas que tienen buses en operación.
    effect(() => {
      const routeNames = new Set(this.rows().map((row) => row.routeName));
      this.drawActiveRoutes(routeNames);
    });
  }

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.map = L.map(this.mapContainer().nativeElement, { zoomControl: true, attributionControl: false }).setView(
        this.mapRegion.initialCenter(),
        14,
        { animate: false },
      );
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(this.map);
      this.pathsLayer.addTo(this.map);
    });
    this.tick = setInterval(() => this.now.set(Date.now()), TICK_MS);
    this.syncMarkers(this.rows());
    this.drawActiveRoutes(new Set(this.rows().map((row) => row.routeName)));
  }

  ngOnDestroy(): void {
    this.fleet.stop();
    if (this.tick) clearInterval(this.tick);
    this.map?.remove();
    this.map = null;
    this.markers.clear();
  }

  focusBus(row: FleetRow): void {
    this.selectedBusId.set(row.busId);
    const marker = this.markers.get(row.busId);
    if (!this.map || !marker) return;
    this.map.setView(marker.getLatLng(), Math.max(this.map.getZoom(), 16), { animate: true });
    marker.openPopup();
  }

  showAll(): void {
    this.selectedBusId.set(null);
    this.fitToFleet();
  }

  private syncMarkers(rows: FleetRow[]): void {
    const map = this.map;
    if (!map) return;

    const visible = new Set(rows.map((row) => row.busId));
    for (const [busId, marker] of this.markers) {
      if (!visible.has(busId)) {
        marker.remove();
        this.markers.delete(busId);
      }
    }

    for (const row of rows) {
      const popup = this.popupHtml(row);
      const existing = this.markers.get(row.busId);
      if (existing) {
        existing.setLatLng([row.lat, row.lng]);
        existing.setIcon(this.busIcon(row.freshness));
        existing.setPopupContent(popup);
      } else {
        const marker = L.marker([row.lat, row.lng], { icon: this.busIcon(row.freshness) }).bindPopup(popup);
        marker.addTo(map);
        this.markers.set(row.busId, marker);
      }
    }

    if (!this.fittedOnce && rows.length) {
      this.fittedOnce = true;
      this.fitToFleet();
    }
  }

  private fitToFleet(): void {
    if (!this.map || !this.markers.size) return;
    const bounds = L.latLngBounds([...this.markers.values()].map((marker) => marker.getLatLng()));
    this.map.fitBounds(bounds.pad(0.3), { maxZoom: 16, animate: false });
  }

  private drawActiveRoutes(routeNames: Set<string>): void {
    if (!this.map) return;
    this.pathsLayer.clearLayers();
    for (const route of this.routesService.routes()) {
      if (!routeNames.has(route.name) || route.pathCoordinates.length < 2) continue;
      L.polyline(
        route.pathCoordinates.map((point) => [point.lat, point.lng] as [number, number]),
        { color: '#dc2626', weight: 4, opacity: 0.45 },
      ).addTo(this.pathsLayer);
    }
  }

  private busIcon(freshness: FleetFreshness): L.DivIcon {
    const color = freshness === 'fresh' ? '#16a34a' : '#f59e0b';
    return L.divIcon({
      className: 'stu-fleet-marker',
      html: `<div style="width:26px;height:26px;border-radius:50%;border:2px solid #fff;background:${color};box-shadow:0 6px 16px rgba(15,23,42,.35);display:flex;align-items:center;justify-content:center;font-size:12px;line-height:1">🚌</div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
      popupAnchor: [0, -14],
    });
  }

  private popupHtml(row: FleetRow): string {
    const escape = (value: string) =>
      value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
    const state = row.freshness === 'fresh' ? 'Transmitiendo' : 'Sin reportar hace más de 1 min';
    return `<div style="min-width:170px">
      <p style="margin:0;font-weight:800">Bus ${escape(row.plate)}</p>
      <p style="margin:2px 0 0">${escape(row.routeName)}</p>
      <p style="margin:2px 0 0;opacity:.75">${escape(row.driverName)}</p>
      <p style="margin:6px 0 0;opacity:.75">${row.speedKmh} km/h · ${escape(row.ago)}</p>
      <p style="margin:2px 0 0;font-weight:700">${state}</p>
    </div>`;
  }
}

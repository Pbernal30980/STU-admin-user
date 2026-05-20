import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Firestore, collection, onSnapshot } from '@angular/fire/firestore';
import * as L from 'leaflet';

interface RouteDocument {
  id: string;
  name: string;
  description: string;
  stopIds: string[];
  etaLabel: string;
  isActive: boolean;
}

interface StopDocument {
  id: string;
  name: string;
  description: string;
  latitude: number;
  longitude: number;
}

@Component({
  standalone: true,
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App implements AfterViewInit, OnDestroy {
  private readonly firestore = inject(Firestore);
  private readonly routesCollection = collection(this.firestore, 'Rutas');
  private readonly stopsCollection = collection(this.firestore, 'Paradas');

  mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapContainer');
  bottomSheet = viewChild<ElementRef<HTMLElement>>('bottomSheet');

  private map: L.Map | null = null;
  private routeMarkers = L.layerGroup();
  private routesUnsubscribe: (() => void) | null = null;
  private stopsUnsubscribe: (() => void) | null = null;
  private panelDragStartY = 0;
  private panelDragStartOffset = 0;
  private panelInteractionMoved = false;
  private readonly panelPeekHeight = 88;
  private readonly desktopBreakpoint = 768;

  private readonly resizeListener = () => {
    this.updateViewportMode();
  };

  protected readonly loading = signal(true);
  protected readonly routes = signal<RouteDocument[]>([]);
  protected readonly stops = signal<StopDocument[]>([]);
  protected readonly selectedRouteId = signal<string | null>(null);
  protected readonly mapReady = signal(false);
  protected readonly searchQuery = signal('');
  protected readonly theme = signal<'light' | 'dark'>('light');
  protected readonly panelExpanded = signal(false);
  protected readonly panelDragging = signal(false);
  protected readonly panelDragOffset = signal(0);
  protected readonly viewportMode = signal<'mobile' | 'desktop'>('mobile');
  protected readonly mapCenter: [number, number] = [4.0847, -76.1954];

  protected readonly stopsById = computed(() => {
    return new Map(this.stops().map((stop) => [stop.id, stop]));
  });

  protected readonly activeRoutes = computed(() => {
    return this.routes()
      .filter((route) => route.isActive)
      .sort((left, right) => {
        const etaDiff = this.extractEtaMinutes(left.etaLabel) - this.extractEtaMinutes(right.etaLabel);
        if (etaDiff !== 0) {
          return etaDiff;
        }

        return left.name.localeCompare(right.name);
      });
  });

  protected readonly inactiveRoutes = computed(() => {
    return this.routes()
      .filter((route) => !route.isActive)
      .sort((left, right) => left.name.localeCompare(right.name));
  });

  protected readonly visibleActiveRoutes = computed(() => {
    return this.activeRoutes().filter((route) => this.matchesSearch(route));
  });

  protected readonly visibleInactiveRoutes = computed(() => {
    return this.inactiveRoutes().filter((route) => this.matchesSearch(route));
  });

  protected readonly visibleRoutesCount = computed(() => {
    return this.visibleActiveRoutes().length + this.visibleInactiveRoutes().length;
  });

  protected readonly selectedRoute = computed(() => {
    return this.routes().find((route) => route.id === this.selectedRouteId()) ?? null;
  });

  protected readonly selectedStops = computed(() => {
    const selectedRoute = this.selectedRoute();

    if (!selectedRoute) {
      return [] as StopDocument[];
    }

    return selectedRoute.stopIds
      .map((stopId) => this.stopsById().get(stopId))
      .filter((stop): stop is StopDocument => Boolean(stop));
  });

  constructor() {
    this.hydrateTheme();
    this.updateViewportMode();
    window.addEventListener('resize', this.resizeListener);

    effect(() => {
      if (!this.mapReady()) {
        return;
      }

      this.renderSelectedRouteStops();
    });

    effect(() => {
      const selectedRoute = this.selectedRoute();

      if (!selectedRoute) {
        this.clearSelectedRoute();
      }
    });

    this.startRealtimeListeners();
  }

  ngAfterViewInit(): void {
    this.initMap();
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.resizeListener);

    this.routesUnsubscribe?.();
    this.stopsUnsubscribe?.();

    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }

  protected selectRoute(route: RouteDocument): void {
    this.selectedRouteId.set(route.id);
    this.panelExpanded.set(true);
  }

  protected clearSelection(): void {
    this.selectedRouteId.set(null);
    this.clearSelectedRoute();
  }

  protected setSearchQuery(value: string): void {
    this.searchQuery.set(value);
  }

  protected clearSearch(): void {
    this.searchQuery.set('');
  }

  protected toggleTheme(): void {
    const nextTheme = this.theme() === 'dark' ? 'light' : 'dark';
    this.applyTheme(nextTheme);
  }

  protected isDarkTheme(): boolean {
    return this.theme() === 'dark';
  }

  protected panelTransform(): string {
    const translateX = this.viewportMode() === 'desktop' ? '-50%' : '0';

    if (this.panelDragging()) {
      return `translateX(${translateX}) translateY(${this.panelDragOffset()}px)`;
    }

    const translateY = this.panelExpanded() ? '0px' : `calc(100% - ${this.panelPeekHeight}px)`;
    return `translateX(${translateX}) translateY(${translateY})`;
  }

  protected beginPanelDrag(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }

    const bottomSheetElement = this.bottomSheet()?.nativeElement;
    if (!bottomSheetElement) {
      return;
    }

    (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId);
    this.panelDragging.set(true);
    this.panelDragStartY = event.clientY;
    this.panelDragStartOffset = this.panelExpanded() ? 0 : this.getPanelCollapsedOffset();
    this.panelDragOffset.set(this.panelDragStartOffset);
    this.panelInteractionMoved = false;
  }

  protected updatePanelDrag(event: PointerEvent): void {
    if (!this.panelDragging()) {
      return;
    }

    event.preventDefault();

    const collapsedOffset = this.getPanelCollapsedOffset();
    const nextOffset = this.panelDragStartOffset + (event.clientY - this.panelDragStartY);
    const clampedOffset = Math.min(collapsedOffset, Math.max(0, nextOffset));

    if (Math.abs(event.clientY - this.panelDragStartY) > 6) {
      this.panelInteractionMoved = true;
    }

    this.panelDragOffset.set(clampedOffset);
  }

  protected endPanelDrag(event: PointerEvent): void {
    if (!this.panelDragging()) {
      return;
    }

    event.preventDefault();

    const collapsedOffset = this.getPanelCollapsedOffset();
    const currentExpanded = this.panelExpanded();

    if (!this.panelInteractionMoved) {
      this.panelExpanded.set(!currentExpanded);
    } else {
      const shouldCollapse = this.panelDragOffset() > collapsedOffset * 0.45;
      this.panelExpanded.set(!shouldCollapse);
    }

    this.panelDragging.set(false);
    this.panelDragOffset.set(0);
    this.panelInteractionMoved = false;
  }

  protected isSelectedRoute(routeId: string): boolean {
    return this.selectedRouteId() === routeId;
  }

  protected formatEta(etaLabel: string): string {
    return etaLabel || 'Sin ETA';
  }

  private hydrateTheme(): void {
    const storedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    this.applyTheme(storedTheme === 'dark' || (!storedTheme && prefersDark) ? 'dark' : 'light');
  }

  private applyTheme(theme: 'light' | 'dark'): void {
    this.theme.set(theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('theme', theme);
  }

  private matchesSearch(route: RouteDocument): boolean {
    const query = this.searchQuery().trim().toLowerCase();

    if (!query) {
      return true;
    }

    return [route.name, route.description, route.etaLabel]
      .filter((value): value is string => Boolean(value))
      .some((value) => value.toLowerCase().includes(query));
  }

  private startRealtimeListeners(): void {
    this.routesUnsubscribe = onSnapshot(
      this.routesCollection,
      (snapshot) => {
        const mappedRoutes = snapshot.docs.map((docSnapshot) => this.mapRouteDocument(docSnapshot.id, docSnapshot.data()));
        this.routes.set(mappedRoutes);

        const selectedRouteId = this.selectedRouteId();
        if (selectedRouteId && !mappedRoutes.some((route) => route.id === selectedRouteId)) {
          this.selectedRouteId.set(null);
        }

        this.loading.set(false);
      },
      (error) => {
        console.error('[user-web] Error al leer rutas:', error);
        this.loading.set(false);
      },
    );

    this.stopsUnsubscribe = onSnapshot(
      this.stopsCollection,
      (snapshot) => {
        const mappedStops = snapshot.docs.map((docSnapshot) => this.mapStopDocument(docSnapshot.id, docSnapshot.data()));
        this.stops.set(mappedStops);
      },
      (error) => {
        console.error('[user-web] Error al leer paradas:', error);
      },
    );
  }

  private initMap(): void {
    const mapHost = this.mapContainer()?.nativeElement;
    if (!mapHost || this.map) {
      return;
    }

    this.map = L.map(mapHost, {
      zoomControl: false,
      attributionControl: false,
      preferCanvas: true,
      dragging: true,
      touchZoom: true,
      doubleClickZoom: true,
      scrollWheelZoom: true,
    }).setView(this.mapCenter, 14);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(this.map);

    this.routeMarkers.addTo(this.map);
    this.mapReady.set(true);
    this.renderSelectedRouteStops();
  }

  private renderSelectedRouteStops(): void {
    if (!this.map) {
      return;
    }

    this.routeMarkers.clearLayers();

    const selectedStops = this.selectedStops();

    if (!selectedStops.length) {
      this.map.setView(this.mapCenter, 14);
      return;
    }

    const bounds = L.latLngBounds([]);

    selectedStops.forEach((stop) => {
      const marker = L.marker([stop.latitude, stop.longitude], {
        icon: L.divIcon({
          className: 'stu-stop-marker',
          html: `
            <div class="stop-pin">
              <span class="stop-core"></span>
            </div>
          `,
          iconSize: [28, 28],
          iconAnchor: [14, 28],
          popupAnchor: [0, -28],
        }),
      });

      marker.bindPopup(`
        <div class="stop-popup">
          <strong>${stop.name}</strong>
          <p>${stop.description || 'Parada de la ruta seleccionada'}</p>
        </div>
      `);

      marker.addTo(this.routeMarkers);
      bounds.extend([stop.latitude, stop.longitude]);
    });

    if (bounds.isValid()) {
      if (selectedStops.length === 1) {
        this.map.setView([selectedStops[0].latitude, selectedStops[0].longitude], 16);
      } else {
        this.map.fitBounds(bounds, { padding: [36, 36] });
      }
    }
  }

  private clearSelectedRoute(): void {
    if (!this.map) {
      return;
    }

    this.routeMarkers.clearLayers();
    this.map.setView(this.mapCenter, 14);
  }

  private mapRouteDocument(id: string, data: Record<string, unknown>): RouteDocument {
    const stopIds = this.readStringArray(data, ['Paradas', 'stops', 'Stops', 'paradas']);
    const etaLabel = this.readEtaLabel(data);

    return {
      id,
      name: this.readString(data, ['Nombre', 'name', 'nombre']) || 'Ruta sin nombre',
      description: this.readString(data, ['Descripcion', 'description', 'descripcion']) || '',
      stopIds,
      etaLabel,
      isActive: this.readBoolean(data, ['Estado', 'estado', 'status', 'Status', 'Activo', 'activo', 'EnServicio', 'enServicio'], true),
    };
  }

  private mapStopDocument(id: string, data: Record<string, unknown>): StopDocument {
    return {
      id,
      name: this.readString(data, ['Nombre', 'name', 'nombre']) || 'Parada sin nombre',
      description: this.readString(data, ['Descripcion', 'description', 'descripcion']) || '',
      latitude: this.readNumber(data, ['Latitud', 'latitude', 'latitud']) ?? 0,
      longitude: this.readNumber(data, ['Longitud', 'longitude', 'longitud']) ?? 0,
    };
  }

  private readString(data: Record<string, unknown>, keys: string[]): string | null {
    for (const key of keys) {
      const value = data[key];
      if (typeof value === 'string' && value.trim()) {
        return value.trim();
      }
    }

    return null;
  }

  private readStringArray(data: Record<string, unknown>, keys: string[]): string[] {
    for (const key of keys) {
      const value = data[key];

      if (Array.isArray(value)) {
        return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      }

      if (typeof value === 'string' && value.trim()) {
        return value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
      }
    }

    return [];
  }

  private readNumber(data: Record<string, unknown>, keys: string[]): number | null {
    for (const key of keys) {
      const value = data[key];

      if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
      }

      if (typeof value === 'string') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) {
          return parsed;
        }
      }
    }

    return null;
  }

  private readBoolean(data: Record<string, unknown>, keys: string[], defaultValue = false): boolean {
    for (const key of keys) {
      const value = data[key];

      if (typeof value === 'boolean') {
        return value;
      }

      if (typeof value === 'number') {
        return value !== 0;
      }

      if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (!normalized) {
          continue;
        }

        if (['activo', 'activa', 'active', 'true', '1', 'si', 'sí', 'on', 'en funcionamiento', 'operando'].includes(normalized)) {
          return true;
        }

        if (['inactivo', 'inactiva', 'inactive', 'false', '0', 'off', 'cerrado', 'detenido'].includes(normalized)) {
          return false;
        }
      }
    }

    return defaultValue;
  }

  private readEtaLabel(data: Record<string, unknown>): string {
    const numericEta = this.readNumber(data, ['ETA', 'eta', 'Eta', 'etaMinutos', 'eta_proxima_parada', 'tiempoEstimado', 'tiempo']);
    if (numericEta !== null) {
      return `${Math.max(0, Math.round(numericEta))} min`;
    }

    const textualEta = this.readString(data, ['ETA', 'eta', 'Eta', 'etaMinutos', 'eta_proxima_parada', 'tiempoEstimado', 'tiempo']);
    return textualEta ?? 'Sin ETA';
  }

  private getPanelCollapsedOffset(): number {
    const bottomSheetElement = this.bottomSheet()?.nativeElement;
    if (!bottomSheetElement) {
      return 0;
    }

    const sheetHeight = bottomSheetElement.getBoundingClientRect().height || bottomSheetElement.offsetHeight;
    return Math.max(0, sheetHeight - this.panelPeekHeight);
  }

  private extractEtaMinutes(etaLabel: string): number {
    const match = etaLabel.match(/\d+/);
    return match ? Number(match[0]) : Number.POSITIVE_INFINITY;
  }

  private updateViewportMode(): void {
    const nextMode = window.innerWidth >= this.desktopBreakpoint ? 'desktop' : 'mobile';
    this.viewportMode.set(nextMode);
  }
}

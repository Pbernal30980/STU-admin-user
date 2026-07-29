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

interface RoutePathPoint {
  lat: number;
  lng: number;
}

interface RouteDocument {
  id: string;
  name: string;
  description: string;
  stopIds: string[];
  etaLabel: string;
  isActive: boolean;
  pathCoordinates: RoutePathPoint[];
}

interface StopDocument {
  id: string;
  name: string;
  description: string;
  latitude: number;
  longitude: number;
}

interface UserLocation {
  lat: number;
  lng: number;
  accuracy: number;
}

interface BusDocument {
  id: string;
  plate: string;
  routeId: string;
  driverId: string;
  isActive: boolean;
}

interface BusLiveLocation {
  busId: string;
  driverId: string;
  lat: number;
  lng: number;
  speed: number;
  bearing: number;
  timestampMs: number;
}

interface BusEtaEstimate {
  etaMinutes: number | null;
  nextStopName: string;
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
  private readonly busesCollection = collection(this.firestore, 'Buses');
  private readonly activeLocationsCollection = collection(this.firestore, 'ubicaciones_activas');

  mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapContainer');
  bottomSheet = viewChild<ElementRef<HTMLElement>>('bottomSheet');

  private map: L.Map | null = null;
  private readonly routeLayer = L.layerGroup();
  private readonly userLayer = L.layerGroup();
  private readonly busLayer = L.layerGroup();
  private routesUnsubscribe: (() => void) | null = null;
  private stopsUnsubscribe: (() => void) | null = null;
  private busesUnsubscribe: (() => void) | null = null;
  private busLocationsUnsubscribe: (() => void) | null = null;
  private geolocationWatchId: number | null = null;
  private panelDragStartY = 0;
  private panelDragStartOffset = 0;
  private panelInteractionMoved = false;
  private readonly desktopBreakpoint = 768;
  private readonly routePalette = ['#2563eb', '#dc2626', '#16a34a'];
  private readonly staleThresholdMs = 120_000;
  private readonly fallbackBusSpeedMps = 5.0; // 18 km/h - más realista para tráfico urbano
  private readonly dwellTimePerStopSeconds = 30; // Tiempo de espera en cada parada intermedia
  private searchPreviousRouteId: string | null = null;
  private searchPreviousPanelExpanded = false;
  private suppressMapInteractionTracking = false;
  private shouldAutoFitMap = true;
  private pendingFocusRouteId: string | null = null;

  private readonly resizeListener = () => {
    this.updateViewportMode();
  };

  protected readonly loading = signal(true);
  protected readonly routes = signal<RouteDocument[]>([]);
  protected readonly stops = signal<StopDocument[]>([]);
  protected readonly buses = signal<BusDocument[]>([]);
  protected readonly busLocations = signal<BusLiveLocation[]>([]);
  protected readonly selectedRouteId = signal<string | null>(null);
  protected readonly mapReady = signal(false);
  protected readonly searchQuery = signal('');
  protected readonly theme = signal<'light' | 'dark'>('light');
  protected readonly panelExpanded = signal(false);
  protected readonly panelDragging = signal(false);
  protected readonly panelDragOffset = signal(0);
  protected readonly viewportMode = signal<'mobile' | 'desktop'>('mobile');
  protected readonly userLocation = signal<UserLocation | null>(null);
  protected readonly locationStatus = signal<'idle' | 'locating' | 'ready' | 'error'>('idle');
  protected readonly locationMessage = signal<string | null>(null);
  protected readonly mapCenter: [number, number] = [4.0847, -76.1954];

  protected readonly stopsById = computed(() => new Map(this.stops().map((stop) => [stop.id, stop])));

  protected readonly activeRoutes = computed(() => {
    return this.routes()
      .filter((route) => this.isRouteOperational(route))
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
      .filter((route) => !this.isRouteOperational(route))
      .sort((left, right) => left.name.localeCompare(right.name));
  });

  protected readonly visibleActiveRoutes = computed(() => this.activeRoutes().filter((route) => this.matchesSearch(route)));
  protected readonly visibleInactiveRoutes = computed(() => this.inactiveRoutes().filter((route) => this.matchesSearch(route)));
  protected readonly visibleRoutesCount = computed(() => this.visibleActiveRoutes().length + this.visibleInactiveRoutes().length);
  protected readonly visibleRoutes = computed(() => [...this.visibleActiveRoutes(), ...this.visibleInactiveRoutes()]);
  protected readonly searchModeActive = computed(() => this.searchQuery().trim().length > 0);
  protected readonly searchResultRoutes = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();

    if (!query) {
      return [] as RouteDocument[];
    }

    return this.routes()
      .filter((route) => this.matchesSearch(route, query))
      .sort((left, right) => left.name.localeCompare(right.name));
  });
  protected readonly searchResultsCount = computed(() => this.searchResultRoutes().length);

  protected readonly selectedRoute = computed(() => {
    return this.routes().find((route) => route.id === this.selectedRouteId()) ?? null;
  });

  protected readonly routesById = computed(() => new Map(this.routes().map((route) => [route.id, route])));
  protected readonly busesById = computed(() => new Map(this.buses().map((bus) => [bus.id, bus])));

  protected readonly visibleBusLocations = computed(() => {
    const selectedRoute = this.selectedRoute();
    if (!selectedRoute) {
      return [] as BusLiveLocation[];
    }

    const activeByRoute = this.activeBusLocationsByRoute();
    const busesById = this.busesById();
    const activeRouteLocations = activeByRoute.get(selectedRoute.id) ?? [];

    return this.busLocations().filter((location) => {
      const bus = busesById.get(location.busId);
      if (!bus || !bus.isActive) {
        return false;
      }

      if (!activeRouteLocations.some((item) => item.busId === location.busId)) {
        return false;
      }

      return true;
    });
  });

  protected readonly activeBusLocationsByRoute = computed(() => {
    const busesById = this.busesById();
    const now = Date.now();
    const grouped = new Map<string, BusLiveLocation[]>();

    this.busLocations().forEach((location) => {
      const bus = busesById.get(location.busId);
      if (!bus || !bus.isActive || !bus.routeId) {
        return;
      }

      if (now - location.timestampMs > this.staleThresholdMs) {
        return;
      }

      const current = grouped.get(bus.routeId) ?? [];
      current.push(location);
      grouped.set(bus.routeId, current);
    });

    return grouped;
  });

  protected readonly routeEtaById = computed(() => {
    const routes = this.routes();
    const activeLocationsByRoute = this.activeBusLocationsByRoute();
    const etaMap = new Map<string, number | null>();

    routes.forEach((route) => {
      const activeBuses = activeLocationsByRoute.get(route.id) ?? [];
      if (!activeBuses.length) {
        etaMap.set(route.id, null);
        return;
      }

      const routeStops = route.stopIds
        .map((stopId) => this.stopsById().get(stopId))
        .filter((stop): stop is StopDocument => Boolean(stop));

      if (!routeStops.length) {
        etaMap.set(route.id, null);
        return;
      }

      const bestEta = activeBuses
        .map((location) => this.estimateBusEtaForRoute(location, route, routeStops).etaMinutes)
        .filter((value): value is number => value !== null)
        .sort((left, right) => left - right);

      etaMap.set(route.id, bestEta.length ? bestEta[0] : null);
    });

    return etaMap;
  });

  protected readonly selectedRouteActiveBuses = computed(() => {
    const route = this.selectedRoute();
    if (!route) {
      return [] as Array<{ plate: string; etaMinutes: number | null; nextStopName: string }>;
    }

    const busesById = this.busesById();
    const routeStops = this.selectedStops();
    const activeLocations = this.activeBusLocationsByRoute().get(route.id) ?? [];

    return activeLocations.map((location) => {
      const bus = busesById.get(location.busId);
      const etaEstimate = this.estimateBusEtaForRoute(location, route, routeStops);

      return {
        plate: bus?.plate || location.busId,
        etaMinutes: etaEstimate.etaMinutes,
        nextStopName: etaEstimate.nextStopName,
      };
    });
  });

  protected readonly selectedRouteHasActiveBuses = computed(() => this.selectedRouteActiveBuses().length > 0);

  protected readonly selectedRoutePrimaryBus = computed(() => {
    return this.selectedRouteActiveBuses()
      .slice()
      .sort((left, right) => (left.etaMinutes ?? Number.POSITIVE_INFINITY) - (right.etaMinutes ?? Number.POSITIVE_INFINITY))[0] ?? null;
  });

  protected readonly defaultMapRoutes = computed(() => {
    const routes = this.visibleRoutes();
    return routes.length <= 3 ? routes : [];
  });

  protected readonly mapRoutes = computed(() => {
    const selectedRoute = this.selectedRoute();

    if (selectedRoute) {
      return [selectedRoute];
    }

    return this.defaultMapRoutes();
  });

  protected readonly mapRoutesCount = computed(() => this.mapRoutes().length);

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
      this.mapRoutes();
      this.userLocation();
      this.locationStatus();
      this.selectedStops();
      this.visibleBusLocations();

      if (!this.mapReady()) {
        return;
      }

      this.map?.invalidateSize();
      this.renderMapContent();
    });

    effect(() => {
      const selectedRouteId = this.selectedRouteId();

      if (selectedRouteId && !this.selectedRoute()) {
        this.selectedRouteId.set(null);
      }
    });

    this.startRealtimeListeners();
  }

  ngAfterViewInit(): void {
    this.initMap();
    this.startLocationTracking();
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.resizeListener);

    this.routesUnsubscribe?.();
    this.stopsUnsubscribe?.();
    this.busesUnsubscribe?.();
    this.busLocationsUnsubscribe?.();

    if (this.geolocationWatchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.geolocationWatchId);
      this.geolocationWatchId = null;
    }

    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }

  protected selectRoute(route: RouteDocument): void {
    if (this.selectedRouteId() === route.id) {
      this.clearSelection();
      return;
    }

    this.selectedRouteId.set(route.id);
    this.pendingFocusRouteId = route.id;
    this.panelExpanded.set(this.searchModeActive());
  }

  protected clearSelection(): void {
    this.selectedRouteId.set(null);
    this.pendingFocusRouteId = null;
    this.shouldAutoFitMap = true;
  }

  protected setSearchQuery(value: string): void {
    const isEnteringSearch = !this.searchModeActive() && value.trim().length > 0;

    if (isEnteringSearch) {
      this.searchPreviousRouteId = this.selectedRouteId();
      this.searchPreviousPanelExpanded = this.panelExpanded();
    }

    this.searchQuery.set(value);

    if (value.trim()) {
      this.panelExpanded.set(true);
    }
  }

  protected clearSearch(): void {
    this.searchQuery.set('');
  }

  protected showSearchResults(): void {
    if (this.searchQuery().trim()) {
      this.panelExpanded.set(true);
    }
  }

  protected restorePanelContent(): void {
    const routeIdToRestore = this.searchPreviousRouteId;

    this.searchQuery.set('');
    this.searchPreviousRouteId = null;

    if (routeIdToRestore && this.routesById().has(routeIdToRestore)) {
      this.selectedRouteId.set(routeIdToRestore);
      this.pendingFocusRouteId = routeIdToRestore;
    } else {
      this.clearSelection();
    }

    this.panelExpanded.set(this.searchPreviousPanelExpanded);
  }

  protected getRouteStops(route: RouteDocument): StopDocument[] {
    return route.stopIds
      .map((stopId) => this.stopsById().get(stopId))
      .filter((stop): stop is StopDocument => Boolean(stop));
  }

  protected getRouteStopsPreview(route: RouteDocument, limit = 3): StopDocument[] {
    return this.getRouteStops(route).slice(0, limit);
  }

  protected hasMoreRouteStops(route: RouteDocument, limit = 3): boolean {
    return this.getRouteStops(route).length > limit;
  }

  protected toggleTheme(): void {
    const nextTheme = this.theme() === 'dark' ? 'light' : 'dark';
    this.applyTheme(nextTheme);
  }

  protected isDarkTheme(): boolean {
    return this.theme() === 'dark';
  }

  protected shouldShowLocationBanner(): boolean {
    return !(this.viewportMode() === 'mobile' && !!this.selectedRoute() && !this.panelExpanded());
  }

  protected panelTransform(): string {
    const translateX = this.viewportMode() === 'desktop' ? '-50%' : '0';
    const peekHeight = this.getPanelPeekHeight();

    if (this.panelDragging()) {
      return `translateX(${translateX}) translateY(${this.panelDragOffset()}px)`;
    }

    const translateY = this.panelExpanded() ? '0px' : `calc(100% - ${peekHeight}px)`;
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

  protected getRouteEtaLabel(route: RouteDocument): string | null {
    const eta = this.routeEtaById().get(route.id);
    if (eta !== undefined && eta !== null) {
      return `${eta} min`;
    }

    const fallbackEta = this.extractEtaMinutes(route.etaLabel);
    if (Number.isFinite(fallbackEta)) {
      return `${Math.max(0, Math.round(fallbackEta))} min`;
    }

    return null;
  }

  protected getRouteEnabledLabel(route: RouteDocument): string {
    return this.isRouteOperational(route) ? 'Activa' : 'Inactiva';
  }

  protected getStopShortLabel(stop: StopDocument, index: number): string {
    const trimmedName = stop.name.trim();

    if (/^P\d+$/i.test(trimmedName) || trimmedName.length <= 3) {
      return trimmedName.toUpperCase();
    }

    const initials = trimmedName
      .split(/\s+/)
      .map((word) => word[0]?.toUpperCase() ?? '')
      .join('')
      .slice(0, 2);

    if (initials.length >= 2) {
      return initials;
    }

    return `P${index + 1}`;
  }

  protected isRouteEnabled(route: RouteDocument): boolean {
    return this.isRouteOperational(route);
  }

  protected isRouteOperational(route: RouteDocument): boolean {
    if (!route.isActive) {
      return false;
    }

    return (this.activeBusLocationsByRoute().get(route.id)?.length ?? 0) > 0;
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

  private matchesSearch(route: RouteDocument, normalizedQuery = this.searchQuery().trim().toLowerCase()): boolean {
    if (!normalizedQuery) {
      return true;
    }

    const routeMatches = [route.name, route.description]
      .filter((value): value is string => Boolean(value))
      .some((value) => value.toLowerCase().includes(normalizedQuery));

    if (routeMatches) {
      return true;
    }

    return route.stopIds
      .map((stopId) => this.stopsById().get(stopId))
      .filter((stop): stop is StopDocument => Boolean(stop))
      .some((stop) => {
        return [stop.name, stop.description]
          .filter((value): value is string => Boolean(value))
          .some((value) => value.toLowerCase().includes(normalizedQuery));
      });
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

    this.busesUnsubscribe = onSnapshot(
      this.busesCollection,
      (snapshot) => {
        const mappedBuses = snapshot.docs.map((docSnapshot) => this.mapBusDocument(docSnapshot.id, docSnapshot.data()));
        this.buses.set(mappedBuses);
      },
      (error) => {
        console.error('[user-web] Error al leer buses:', error);
      },
    );

    this.busLocationsUnsubscribe = onSnapshot(
      this.activeLocationsCollection,
      (snapshot) => {
        const locations = snapshot.docs
          .map((docSnapshot) => this.mapBusLocationDocument(docSnapshot.id, docSnapshot.data()))
          .filter((item): item is BusLiveLocation => item !== null);
        this.busLocations.set(locations);
      },
      (error) => {
        console.error('[user-web] Error al leer ubicaciones activas:', error);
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

    this.map.on('movestart zoomstart', () => {
      if (!this.suppressMapInteractionTracking) {
        this.shouldAutoFitMap = false;
      }
    });

    this.routeLayer.addTo(this.map);
    this.userLayer.addTo(this.map);
    this.busLayer.addTo(this.map);
    this.mapReady.set(true);
    this.renderMapContent();
  }

  private startLocationTracking(): void {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.locationStatus.set('error');
      this.locationMessage.set('La geolocalización no está disponible en este navegador.');
      return;
    }

    this.locationStatus.set('locating');
    this.locationMessage.set('Buscando tu ubicación con alta precisión...');

    this.geolocationWatchId = navigator.geolocation.watchPosition(
      (position) => {
        this.userLocation.set({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy || 0,
        });
        this.locationStatus.set('ready');
        this.locationMessage.set(
          position.coords.accuracy
            ? `Ubicación precisa encontrada. Exactitud aproximada: ${Math.round(position.coords.accuracy)} m.`
            : 'Ubicación precisa encontrada.',
        );
      },
      (error) => {
        this.locationStatus.set('error');

        if (error.code === error.PERMISSION_DENIED) {
          this.locationMessage.set('Debes permitir la ubicación para mostrar tu punto azul en el mapa.');
          return;
        }

        this.locationMessage.set('No se pudo obtener tu ubicación en este momento.');
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      },
    );
  }

  private renderMapContent(): void {
    if (!this.map) {
      return;
    }

    this.routeLayer.clearLayers();
    this.userLayer.clearLayers();
    this.busLayer.clearLayers();

    const routesToDraw = this.mapRoutes();
    const selectedRoute = this.selectedRoute();
    const selectedStops = this.selectedStops();
    const visibleBusLocations = this.visibleBusLocations();
    const busesById = this.busesById();
    const routesById = this.routesById();
    const userLocation = this.userLocation();
    const bounds = L.latLngBounds([]);
    const selectionBounds = L.latLngBounds([]);
    const shouldFocusSelectedRoute = selectedRoute?.id === this.pendingFocusRouteId;

    routesToDraw.forEach((route, index) => {
      const path = this.getRoutePath(route);

      if (!path.length) {
        return;
      }

      const isSelected = selectedRoute?.id === route.id;
      const color = isSelected ? '#2563eb' : this.routePalette[index % this.routePalette.length];

      L.polyline(path.map((point) => [point.lat, point.lng]), {
        color,
        weight: isSelected ? 6 : 4,
        opacity: isSelected ? 0.96 : 0.78,
        lineJoin: 'round',
      }).addTo(this.routeLayer);

      path.forEach((point) => {
        bounds.extend([point.lat, point.lng]);
        if (isSelected) {
          selectionBounds.extend([point.lat, point.lng]);
        }
      });
    });

    if (selectedRoute && selectedStops.length) {
      selectedStops.forEach((stop, index) => {
        const shortLabel = this.getStopShortLabel(stop, index);
        const marker = L.marker([stop.latitude, stop.longitude], {
          icon: L.divIcon({
            className: 'stu-stop-marker',
            html: `
              <div class="stop-pin">
                <span class="stop-label">${shortLabel}</span>
              </div>
            `,
            iconSize: [22, 22],
            iconAnchor: [11, 11],
            popupAnchor: [0, -12],
          }),
        });

        marker.bindTooltip(stop.name, {
          direction: 'top',
          offset: [0, -12],
          opacity: 0.96,
          sticky: true,
          className: 'stu-stop-tooltip',
        });

        marker.bindPopup(`
          <div class="stop-popup">
            <strong>${stop.name}</strong>
            <p>${stop.description || 'Parada de la ruta seleccionada'}</p>
          </div>
        `, {
          className: 'stu-stop-popup',
          closeButton: true,
          autoPan: true,
        });

        marker.addTo(this.routeLayer);
        bounds.extend([stop.latitude, stop.longitude]);
        selectionBounds.extend([stop.latitude, stop.longitude]);
      });
    }

    visibleBusLocations.forEach((location) => {
      const bus = busesById.get(location.busId);
      if (!bus) {
        return;
      }

      const freshnessMs = Date.now() - location.timestampMs;
      const freshness = this.mapBusFreshness(freshnessMs);
      const routeName = routesById.get(bus.routeId)?.name || (bus.routeId ? `Ruta ${bus.routeId}` : 'Sin ruta');

      const busMarker = L.marker([location.lat, location.lng], {
        icon: L.divIcon({
          className: 'stu-bus-marker',
          html: `
            <div style="position: relative; width: 26px; height: 26px; border-radius: 50%; border: 2px solid #ffffff; background: ${freshness.color}; box-shadow: 0 8px 20px rgba(15, 23, 42, 0.35); display: flex; align-items: center; justify-content: center;">
              <span style="font-size: 12px; color: #ffffff; line-height: 1;">🚌</span>
            </div>
          `,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
          popupAnchor: [0, -14],
        }),
      });

      busMarker.bindPopup(`
        <div class="stop-popup">
          <strong>Bus ${bus.plate || location.busId}</strong>
          <p>Ruta: ${routeName}</p>
          <p>Estado: ${freshness.label}</p>
          <p>Velocidad: ${Math.max(0, Math.round(location.speed * 3.6))} km/h</p>
          <p>Actualizado: ${new Date(location.timestampMs).toLocaleTimeString()}</p>
        </div>
      `);

      busMarker.addTo(this.busLayer);
      bounds.extend([location.lat, location.lng]);
    });

    if (userLocation) {
      const userMarker = L.marker([userLocation.lat, userLocation.lng], {
        icon: L.divIcon({
          className: 'stu-current-location-marker',
          html: `
            <div class="user-location-marker">
              <span class="user-location-pulse"></span>
              <span class="user-location-core"></span>
            </div>
          `,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        }),
      });

      userMarker.bindPopup(`
        <div class="stop-popup">
          <strong>Tu ubicación</strong>
          <p>Precisión aproximada: ${Math.round(userLocation.accuracy)} m</p>
        </div>
      `);

      userMarker.addTo(this.userLayer);

      const accuracyRadius = Math.max(18, userLocation.accuracy || 18);
      L.circle([userLocation.lat, userLocation.lng], {
        radius: accuracyRadius,
        color: '#2563eb',
        weight: 2,
        opacity: 0.7,
        fillColor: '#60a5fa',
        fillOpacity: 0.18,
      }).addTo(this.userLayer);

      bounds.extend([userLocation.lat, userLocation.lng]);
    }

    const focusBounds = shouldFocusSelectedRoute
      ? (selectionBounds.isValid() ? selectionBounds : null)
      : bounds;

    if (focusBounds?.isValid()) {
      if (shouldFocusSelectedRoute || this.shouldAutoFitMap) {
        this.suppressMapInteractionTracking = true;
        this.map.fitBounds(focusBounds, this.getMapFitBoundsOptions());
        this.suppressMapInteractionTracking = false;
        if (shouldFocusSelectedRoute) {
          this.pendingFocusRouteId = null;
        }
        this.shouldAutoFitMap = false;
      }
      return;
    }

    if (shouldFocusSelectedRoute) {
      this.pendingFocusRouteId = null;
      return;
    }

    if (this.shouldAutoFitMap) {
      this.suppressMapInteractionTracking = true;
      this.map.setView(this.mapCenter, 14);
      this.suppressMapInteractionTracking = false;
      this.shouldAutoFitMap = false;
    }
  }

  private getRoutePath(route: RouteDocument): RoutePathPoint[] {
    if (route.pathCoordinates.length > 0) {
      return route.pathCoordinates;
    }

    const stopPoints = route.stopIds
      .map((stopId) => this.stopsById().get(stopId))
      .filter((stop): stop is StopDocument => Boolean(stop))
      .map((stop) => ({ lat: stop.latitude, lng: stop.longitude }));

    return stopPoints.length >= 2 ? stopPoints : [];
  }

  private mapRouteDocument(id: string, data: Record<string, unknown>): RouteDocument {
    const stopIds = this.readStringArray(data, ['ParadasOrdenadas', 'Paradas', 'stopIdsOrdered', 'stops', 'Stops', 'paradas']);
    const etaLabel = this.readEtaLabel(data);

    return {
      id,
      name: this.readString(data, ['Nombre', 'name', 'nombre']) || 'Ruta sin nombre',
      description: this.readString(data, ['Descripcion', 'description', 'descripcion']) || '',
      stopIds,
      etaLabel,
      isActive: this.readBoolean(data, ['Activa', 'isActive', 'active', 'Activo', 'activo', 'EnServicio', 'enServicio'], false),
      pathCoordinates: this.readPathCoordinates(data),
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

  private mapBusDocument(id: string, data: Record<string, unknown>): BusDocument {
    return {
      id,
      plate: this.readString(data, ['plate', 'Placa']) || 'Sin placa',
      routeId: this.readString(data, ['routeId']) || '',
      driverId: this.readString(data, ['driverId']) || '',
      isActive: this.readBoolean(data, ['isActive', 'Activo'], true),
    };
  }

  private mapBusLocationDocument(id: string, data: Record<string, unknown>): BusLiveLocation | null {
    const lat = this.readNumber(data, ['latitud', 'latitude', 'lat']);
    const lng = this.readNumber(data, ['longitud', 'longitude', 'lng']);

    if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return null;
    }

    const timestampMs = this.readTimestampMs(data['timestamp']) ?? Date.now();

    return {
      busId: this.readString(data, ['busId']) || id,
      driverId: this.readString(data, ['driverId']) || '',
      lat,
      lng,
      speed: this.readNumber(data, ['speed']) ?? 0,
      bearing: this.readNumber(data, ['bearing']) ?? 0,
      timestampMs,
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

  private readTimestampMs(value: unknown): number | null {
    if (!value) {
      return null;
    }

    if (value instanceof Date) {
      return value.getTime();
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }

    if (typeof value === 'string') {
      const parsed = Date.parse(value);
      return Number.isNaN(parsed) ? null : parsed;
    }

    if (typeof value === 'object' && value !== null) {
      const maybeTimestamp = value as { toDate?: () => Date; seconds?: number; nanoseconds?: number };

      if (typeof maybeTimestamp.toDate === 'function') {
        return maybeTimestamp.toDate().getTime();
      }

      if (typeof maybeTimestamp.seconds === 'number') {
        const nanos = typeof maybeTimestamp.nanoseconds === 'number' ? maybeTimestamp.nanoseconds : 0;
        return maybeTimestamp.seconds * 1000 + Math.floor(nanos / 1_000_000);
      }
    }

    return null;
  }

  private mapBusFreshness(ageMs: number): { label: string; color: string } {
    if (ageMs <= 30_000) {
      return { label: 'En tiempo real', color: '#16a34a' };
    }

    if (ageMs <= 120_000) {
      return { label: 'Con retraso', color: '#d97706' };
    }

    return { label: 'Sin señal reciente', color: '#6b7280' };
  }

  private estimateBusEtaForRoute(location: BusLiveLocation, route: RouteDocument, routeStops: StopDocument[]): BusEtaEstimate {
    if (!routeStops.length) {
      return { etaMinutes: null, nextStopName: 'Sin parada próxima' };
    }

    const nearestStopIndex = routeStops.reduce<number>((bestIndex, stop, index) => {
      const bestDistance = this.haversineMeters(
        location.lat,
        location.lng,
        routeStops[bestIndex].latitude,
        routeStops[bestIndex].longitude,
      );
      const currentDistance = this.haversineMeters(location.lat, location.lng, stop.latitude, stop.longitude);
      return currentDistance < bestDistance ? index : bestIndex;
    }, 0);

    const nextStopIndex = this.getLikelyNextStopIndex(location, routeStops, nearestStopIndex);
    const nextStop = routeStops[nextStopIndex] ?? routeStops[nearestStopIndex];

    let distanceMeters = this.haversineMeters(location.lat, location.lng, nextStop.latitude, nextStop.longitude);
    const routePath = this.getRoutePath(route);

    if (routePath.length >= 2) {
      const cumulativeDistances = this.buildCumulativePathDistances(routePath);
      const busPathIndex = this.findNearestPathPointIndex(routePath, location.lat, location.lng);
      const stopPathIndex = this.findNearestPathPointIndex(routePath, nextStop.latitude, nextStop.longitude);

      if (busPathIndex >= 0 && stopPathIndex >= 0) {
        const movingForward = nextStopIndex >= nearestStopIndex;
        distanceMeters = this.estimateDistanceAlongPath(cumulativeDistances, busPathIndex, stopPathIndex, movingForward);
      }
    }

    // Suavizado de velocidad: Si la velocidad reportada es muy baja (bus frenando), usar el promedio
    // Si la velocidad es alta, usar una mezcla para no ser volátil.
    const reportedSpeed = location.speed > 0 ? location.speed : 0;
    const effectiveSpeedMps = reportedSpeed > 2.0
      ? (reportedSpeed * 0.3 + this.fallbackBusSpeedMps * 0.7)
      : this.fallbackBusSpeedMps;

    if (!Number.isFinite(distanceMeters) || effectiveSpeedMps <= 0) {
      return { etaMinutes: null, nextStopName: nextStop?.name || 'Sin parada próxima' };
    }

    // Cálculo base: Tiempo de viaje + Tiempo de espera acumulado (Dwell Time)
    // El dwell time solo aplica si hay paradas intermedias, pero aquí simplificamos
    // asumiendo que llegar a la "próxima" incluye su propia desaceleración.
    const travelTimeSeconds = distanceMeters / effectiveSpeedMps;
    const totalTimeMinutes = Math.max(1, Math.round((travelTimeSeconds + this.dwellTimePerStopSeconds) / 60));

    return {
      etaMinutes: totalTimeMinutes,
      nextStopName: nextStop?.name || 'Sin parada próxima',
    };
  }

  private getLikelyNextStopIndex(location: BusLiveLocation, routeStops: StopDocument[], nearestStopIndex: number): number {
    if (routeStops.length <= 1) {
      return nearestStopIndex;
    }

    const currentBearing = this.normalizeBearing(location.bearing);
    const hasReliableBearing = Number.isFinite(currentBearing) && currentBearing > 0;

    const forwardIndex = Math.min(routeStops.length - 1, nearestStopIndex + 1);
    const backwardIndex = Math.max(0, nearestStopIndex - 1);

    if (!hasReliableBearing || (forwardIndex === nearestStopIndex && backwardIndex === nearestStopIndex)) {
      return forwardIndex !== nearestStopIndex ? forwardIndex : nearestStopIndex;
    }

    const nearestStop = routeStops[nearestStopIndex];
    const forwardStop = routeStops[forwardIndex];
    const backwardStop = routeStops[backwardIndex];

    const forwardBearing = this.calculateBearing(nearestStop.latitude, nearestStop.longitude, forwardStop.latitude, forwardStop.longitude);
    const backwardBearing = this.calculateBearing(nearestStop.latitude, nearestStop.longitude, backwardStop.latitude, backwardStop.longitude);

    const forwardDiff = this.bearingDifference(currentBearing, forwardBearing);
    const backwardDiff = this.bearingDifference(currentBearing, backwardBearing);

    if (forwardDiff <= backwardDiff) {
      return forwardIndex;
    }

    return backwardIndex;
  }

  private findNearestPathPointIndex(path: RoutePathPoint[], lat: number, lng: number): number {
    if (!path.length) {
      return -1;
    }

    return path.reduce<number>((bestIndex, point, index) => {
      const bestDistance = this.haversineMeters(lat, lng, path[bestIndex].lat, path[bestIndex].lng);
      const currentDistance = this.haversineMeters(lat, lng, point.lat, point.lng);
      return currentDistance < bestDistance ? index : bestIndex;
    }, 0);
  }

  private buildCumulativePathDistances(path: RoutePathPoint[]): number[] {
    if (!path.length) {
      return [];
    }

    const cumulative = [0];
    for (let index = 1; index < path.length; index += 1) {
      const previous = path[index - 1];
      const current = path[index];
      const segmentDistance = this.haversineMeters(previous.lat, previous.lng, current.lat, current.lng);
      cumulative[index] = cumulative[index - 1] + segmentDistance;
    }

    return cumulative;
  }

  private estimateDistanceAlongPath(cumulative: number[], busIndex: number, stopIndex: number, movingForward: boolean): number {
    if (!cumulative.length || busIndex < 0 || stopIndex < 0 || busIndex >= cumulative.length || stopIndex >= cumulative.length) {
      return 0;
    }

    const directDistance = Math.abs(cumulative[stopIndex] - cumulative[busIndex]);

    if (movingForward && stopIndex >= busIndex) {
      return cumulative[stopIndex] - cumulative[busIndex];
    }

    if (!movingForward && busIndex >= stopIndex) {
      return cumulative[busIndex] - cumulative[stopIndex];
    }

    return directDistance;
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

  private readPathCoordinates(data: Record<string, unknown>): RoutePathPoint[] {
    const source = data['Camino'] ?? data['pathCoordinates'];

    if (!Array.isArray(source)) {
      return [];
    }

    return source
      .map((item): RoutePathPoint | null => {
        if (!item || typeof item !== 'object') {
          return null;
        }

        const rawPoint = item as Record<string, unknown>;
        const lat = this.readNumber(rawPoint, ['lat', 'latitude', 'Latitud', 'latitud']);
        const lng = this.readNumber(rawPoint, ['lng', 'longitude', 'Longitud', 'longitud']);

        if (lat === null || lng === null) {
          return null;
        }

        return { lat, lng };
      })
      .filter((point): point is RoutePathPoint => point !== null);
  }

  private getPanelCollapsedOffset(): number {
    const bottomSheetElement = this.bottomSheet()?.nativeElement;

    if (!bottomSheetElement) {
      return 0;
    }

    const sheetHeight = bottomSheetElement.getBoundingClientRect().height || bottomSheetElement.offsetHeight;
    return Math.max(0, sheetHeight - this.getPanelPeekHeight());
  }

  private getPanelPeekHeight(): number {
    const fallbackPeekHeight = this.selectedRoute() ? 132 : 72;

    if (this.viewportMode() === 'desktop') {
      return fallbackPeekHeight;
    }

    const bottomSheetElement = this.bottomSheet()?.nativeElement;
    if (!bottomSheetElement) {
      return fallbackPeekHeight;
    }

    return this.getMobileCollapsedPeekHeight(bottomSheetElement, fallbackPeekHeight);
  }

  private getMobileCollapsedPeekHeight(bottomSheetElement: HTMLElement, fallbackPeekHeight: number): number {
    const dragZoneHeight = bottomSheetElement.querySelector<HTMLElement>('.sheet-drag-zone')?.getBoundingClientRect().height ?? 0;
    const summaryHeight = bottomSheetElement.querySelector<HTMLElement>('.sheet-summary')?.getBoundingClientRect().height ?? 0;

    if (dragZoneHeight <= 0 || summaryHeight <= 0) {
      return fallbackPeekHeight;
    }

    const computedStyles = window.getComputedStyle(bottomSheetElement);
    const paddingTop = Number.parseFloat(computedStyles.paddingTop) || 0;
    const paddingBottom = Number.parseFloat(computedStyles.paddingBottom) || 0;
    const borderTopWidth = Number.parseFloat(computedStyles.borderTopWidth) || 0;
    const contentBuffer = this.selectedRoute() ? 4 : 8;

    return Math.ceil(dragZoneHeight + summaryHeight + paddingTop + paddingBottom + borderTopWidth + contentBuffer);
  }

  private getMapFitBoundsOptions(): L.FitBoundsOptions {
    if (this.viewportMode() === 'desktop') {
      return {
        paddingTopLeft: [48, 48],
        paddingBottomRight: [48, 48],
      };
    }

    const bottomSheetElement = this.bottomSheet()?.nativeElement;
    const sheetHeight = bottomSheetElement?.getBoundingClientRect().height || bottomSheetElement?.offsetHeight || 0;
    const visiblePanelHeight = this.panelExpanded() ? sheetHeight : this.getPanelPeekHeight();

    return {
      paddingTopLeft: [24, 116],
      paddingBottomRight: [24, Math.max(176, visiblePanelHeight + 88)],
    };
  }

  private extractEtaMinutes(etaLabel: string): number {
    const match = etaLabel.match(/\d+/);
    return match ? Number(match[0]) : Number.POSITIVE_INFINITY;
  }

  private haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const toRadians = (value: number) => (value * Math.PI) / 180;
    const earthRadius = 6_371_000;
    const dLat = toRadians(lat2 - lat1);
    const dLng = toRadians(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return earthRadius * c;
  }

  private calculateBearing(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const toRadians = (value: number) => (value * Math.PI) / 180;
    const toDegrees = (value: number) => (value * 180) / Math.PI;

    const phi1 = toRadians(lat1);
    const phi2 = toRadians(lat2);
    const lambda = toRadians(lng2 - lng1);

    const y = Math.sin(lambda) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(lambda);
    return this.normalizeBearing(toDegrees(Math.atan2(y, x)));
  }

  private normalizeBearing(value: number): number {
    if (!Number.isFinite(value)) {
      return 0;
    }
    return (value % 360 + 360) % 360;
  }

  private bearingDifference(a: number, b: number): number {
    const diff = Math.abs(this.normalizeBearing(a) - this.normalizeBearing(b));
    return Math.min(diff, 360 - diff);
  }

  private updateViewportMode(): void {
    const nextMode = window.innerWidth >= this.desktopBreakpoint ? 'desktop' : 'mobile';
    this.viewportMode.set(nextMode);
  }
}
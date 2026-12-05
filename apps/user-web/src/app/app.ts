import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EnvironmentInjector,
  NgZone,
  runInInjectionContext,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Firestore, collection, disableNetwork, enableNetwork, onSnapshot } from '@angular/fire/firestore';
import * as L from 'leaflet';
import { environment } from '../environments/environment';
import { EtaStop, computeEta } from './bus-eta';
import { ThemeService } from './theme.service';
import { BusMarkerAnimator, BusMarkerState } from './bus-marker-animator';
import { LATENCY_THRESHOLD_MS, LatencyRecorderService } from './latency-recorder.service';
import { FALLBACK_CENTER, FALLBACK_ZOOM, MapPoint, chooseInitialView } from './map-initial-view';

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

/** ETA calculado por la Cloud Function calcularETA (colección ETA_Vehiculos). */
interface BusEtaDocument {
  busId: string;
  routeId: string;
  nextStopName: string;
  nextStopEtaMinutes: number | null;
  stopEtas: Record<string, number>;
}

/**
 * Componente principal del portal público de consulta de rutas y tiempos estimados.
 * Se conecta a Firestore en tiempo real para mostrar rutas, paradas, buses activos y
 * una experiencia interactiva basada en mapa.
 */
@Component({
  standalone: true,
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App implements AfterViewInit, OnDestroy {
  protected readonly landingPageUrl = environment.production
    ? '/'
    : environment.appEnv === 'staging'
      ? 'https://staging.stu.com/'
      : 'http://localhost:4200/';

  private readonly firestore = inject(Firestore);
  private readonly routesCollection = collection(this.firestore, 'Rutas');
  private readonly stopsCollection = collection(this.firestore, 'Paradas');
  private readonly busesCollection = collection(this.firestore, 'Buses');
  private readonly activeLocationsCollection = collection(this.firestore, 'ubicaciones_activas');
  private readonly busEtasCollection = collection(this.firestore, 'ETA_Vehiculos');

  mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapContainer');
  bottomSheet = viewChild<ElementRef<HTMLElement>>('bottomSheet');

  private map: L.Map | null = null;
  private readonly routeLayer = L.layerGroup();
  private readonly userLayer = L.layerGroup();
  private readonly busLayer = L.layerGroup();
  private readonly ngZone = inject(NgZone);
  private readonly injector = inject(EnvironmentInjector);

  /*
   * Vigilante de la conexión en tiempo real. En celulares, al cambiar de red o bloquear la
   * pantalla, el canal de Firestore puede quedar abierto sin recibir datos (el bus "se congela"
   * hasta recargar). Si un bus en recorrido lleva demasiado sin actualizarse, se reconecta.
   * Un bus activo envía al menos cada 30 s (detenido), así que 45 s sin datos es anómalo.
   */
  private static readonly STALL_THRESHOLD_MS = 45_000;
  private static readonly RECONNECT_COOLDOWN_MS = 60_000;
  private lastReconnectAt = 0;
  private realtimeWatchdog: ReturnType<typeof setInterval> | null = null;
  private readonly onPageResume = () => {
    if (document.visibilityState === 'visible') {
      void this.checkRealtimeConnection(20_000);
    }
  };
  private readonly onOnline = () => void this.checkRealtimeConnection(0);
  // Marcadores de bus persistentes que se deslizan entre posiciones (ver bus-marker-animator.ts).
  private readonly busMarkers = new BusMarkerAnimator(this.busLayer, (fn) => this.ngZone.runOutsideAngular(fn));
  private routesUnsubscribe: (() => void) | null = null;
  private stopsUnsubscribe: (() => void) | null = null;
  private busesUnsubscribe: (() => void) | null = null;
  private busLocationsUnsubscribe: (() => void) | null = null;
  private busEtasUnsubscribe: (() => void) | null = null;
  private geolocationWatchId: number | null = null;
  private panelDragStartY = 0;
  private panelDragStartOffset = 0;
  private panelInteractionMoved = false;
  private readonly desktopBreakpoint = 768;
  private readonly routePalette = ['#2563eb', '#dc2626', '#16a34a'];
  private readonly staleThresholdMs = 120_000;
  private searchPreviousRouteId: string | null = null;
  private searchPreviousPanelExpanded = false;
  private suppressMapInteractionTracking = false;
  private shouldAutoFitMap = true;
  private hasUserInteractedWithMap = false;
  private hasCenteredOnUserLocation = false;
  private pendingFocusRouteId: string | null = null;

  private readonly resizeListener = () => {
    this.updateViewportMode();
  };

  protected readonly loading = signal(true);
  protected readonly routes = signal<RouteDocument[]>([]);
  protected readonly stops = signal<StopDocument[]>([]);
  private readonly stopsLoaded = signal(false);
  protected readonly busEtas = signal<Map<string, BusEtaDocument>>(new Map());
  protected readonly buses = signal<BusDocument[]>([]);
  protected readonly busLocations = signal<BusLiveLocation[]>([]);
  protected readonly selectedRouteId = signal<string | null>(null);
  protected readonly mapReady = signal(false);
  protected readonly searchQuery = signal('');
  private readonly themeService = inject(ThemeService);
  protected readonly latency = inject(LatencyRecorderService);
  protected readonly latencyThresholdMs = LATENCY_THRESHOLD_MS;

  /** Formatea milisegundos como segundos para el panel de latencia. */
  protected seconds(ms: number | null): string {
    return ms === null ? '—' : `${(ms / 1000).toFixed(2)} s`;
  }
  protected readonly panelExpanded = signal(false);

  /*
   * Aviso "Desliza hacia abajo para contraer": aparece al abrir el panel con un tambaleo y se
   * oculta solo (liberando espacio); reaparece mientras se mantiene presionado el tirador.
   */
  protected readonly sheetHintVisible = signal(false);
  protected readonly sheetHintWobble = signal(false);
  /** Cambia cuando el resumen del panel cambia de alto: recalcula la parte visible del panel contraído. */
  private readonly panelLayoutTick = signal(0);
  /** 'down': panel abierto (deslizar para contraer); 'up': panel contraído (deslizar para desplegar). */
  protected readonly sheetHintDirection = signal<'down' | 'up'>('down');
  private static readonly SHEET_HINT_AUTO_HIDE_MS = 3000;
  private static readonly SHEET_HINT_RELEASE_HIDE_MS = 700;
  private sheetHintTimer: ReturnType<typeof setTimeout> | null = null;
  private sheetHintHolding = false;
  private wasPanelExpanded = false;
  protected readonly panelDragging = signal(false);
  protected readonly panelDragOffset = signal(0);
  protected readonly viewportMode = signal<'mobile' | 'desktop'>('mobile');
  protected readonly userLocation = signal<UserLocation | null>(null);
  protected readonly locationStatus = signal<'idle' | 'locating' | 'ready' | 'error'>('idle');
  protected readonly locationMessage = signal<string | null>(null);
  // Solo se usa mientras llega el catálogo; luego la vista inicial la decide chooseInitialView.
  protected readonly mapCenter: [number, number] = [FALLBACK_CENTER.lat, FALLBACK_CENTER.lng];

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

  /**
   * ETA calculado en el navegador con el mismo algoritmo de la Cloud Function (bus-eta.ts).
   * Se usa solo como respaldo cuando no existe ETA_Vehiculos/{bus}, por ejemplo sin plan Blaze.
   */
  protected readonly localBusEtas = computed(() => {
    const busesById = this.busesById();
    const routesById = new Map(this.routes().map((route) => [route.id, route]));
    const stopsById = this.stopsById();
    const etas = new Map<string, BusEtaDocument>();

    this.busLocations().forEach((location) => {
      const route = routesById.get(busesById.get(location.busId)?.routeId ?? '');
      if (!route) {
        return;
      }

      const stops: EtaStop[] = route.stopIds
        .map((stopId) => stopsById.get(stopId))
        .filter((stop): stop is StopDocument => Boolean(stop))
        .map((stop) => ({ id: stop.id, name: stop.name, lat: stop.latitude, lng: stop.longitude }));

      const result = computeEta(
        { lat: location.lat, lng: location.lng, speed: location.speed, bearing: location.bearing },
        stops,
        route.pathCoordinates,
      );
      if (!result) {
        return;
      }

      etas.set(location.busId, {
        busId: location.busId,
        routeId: route.id,
        nextStopName: result.nextStopName,
        nextStopEtaMinutes: result.nextStopEtaMinutes,
        stopEtas: result.stopEtas,
      });
    });

    return etas;
  });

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

      const bestEta = activeBuses
        .map((location) => this.getBusEta(location.busId, route.id)?.nextStopEtaMinutes ?? null)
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
    const activeLocations = this.activeBusLocationsByRoute().get(route.id) ?? [];

    return activeLocations.map((location) => {
      const bus = busesById.get(location.busId);
      const eta = this.getBusEta(location.busId, route.id);

      return {
        plate: bus?.plate || location.busId,
        etaMinutes: eta?.nextStopEtaMinutes ?? null,
        nextStopName: eta?.nextStopName || 'Sin parada próxima',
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
    this.updateViewportMode();
    window.addEventListener('resize', this.resizeListener);

    effect(() => {
      this.mapRoutes();
      this.routes();
      this.stopsLoaded();
      this.loading();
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

    // El alto del resumen cambia después de dibujarse (por ejemplo al seleccionar una ruta aparecen
    // los rectángulos): se observa para que el panel contraído muestre siempre el resumen completo.
    effect((onCleanup) => {
      const summary = this.bottomSheet()?.nativeElement.querySelector<HTMLElement>('.sheet-summary');
      if (!summary || typeof ResizeObserver === 'undefined') {
        return;
      }
      const observer = new ResizeObserver(() => this.panelLayoutTick.update((tick) => tick + 1));
      observer.observe(summary);
      onCleanup(() => observer.disconnect());
    });

    effect(() => {
      const expanded = this.panelExpanded();
      untracked(() => this.onPanelExpandedChange(expanded));
    });

    effect(() => {
      const selectedRouteId = this.selectedRouteId();

      if (selectedRouteId && !this.selectedRoute()) {
        this.selectedRouteId.set(null);
      }
    });

    this.startRealtimeListeners();

    document.addEventListener('visibilitychange', this.onPageResume);
    window.addEventListener('online', this.onOnline);
    this.ngZone.runOutsideAngular(() => {
      this.realtimeWatchdog = setInterval(() => void this.checkRealtimeConnection(), 15_000);
    });
  }

  /** Reconecta Firestore si un bus en recorrido dejó de actualizarse más de lo esperado. */
  private async checkRealtimeConnection(thresholdMs = App.STALL_THRESHOLD_MS): Promise<void> {
    if (document.visibilityState !== 'visible' || !navigator.onLine) {
      return;
    }
    const now = Date.now();
    if (now - this.lastReconnectAt < App.RECONNECT_COOLDOWN_MS) {
      return;
    }
    const newest = Math.max(0, ...this.busLocations().map((location) => location.timestampMs));
    const silenceMs = now - newest;
    // Solo buses en recorrido reciente: una ubicación abandonada hace >10 min no justifica
    // reconectar cada minuto (cada reconexión vuelve a leer los documentos escuchados).
    if (!newest || silenceMs <= Math.max(thresholdMs, 1) || silenceMs > 10 * 60_000) {
      return;
    }

    this.lastReconnectAt = now;
    try {
      await runInInjectionContext(this.injector, () => disableNetwork(this.firestore));
      await runInInjectionContext(this.injector, () => enableNetwork(this.firestore));
      console.info('[user-web] Conexión en tiempo real reiniciada: un bus llevaba', Math.round((now - newest) / 1000), 's sin actualizarse.');
    } catch (error) {
      console.error('[user-web] No se pudo reiniciar la conexión en tiempo real:', error);
    }
  }

  ngAfterViewInit(): void {
    this.initMap();
    this.startLocationTracking();
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.resizeListener);
    document.removeEventListener('visibilitychange', this.onPageResume);
    window.removeEventListener('online', this.onOnline);
    if (this.realtimeWatchdog) {
      clearInterval(this.realtimeWatchdog);
    }
    this.busMarkers.clear();
    this.clearSheetHintTimer();

    this.routesUnsubscribe?.();
    this.stopsUnsubscribe?.();
    this.busesUnsubscribe?.();
    this.busLocationsUnsubscribe?.();
    this.busEtasUnsubscribe?.();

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
    this.themeService.toggle();
  }

  protected isDarkTheme(): boolean {
    return this.themeService.isDark();
  }

  /** Texto corto junto al título del panel; el mensaje completo queda como descripción accesible. */
  protected readonly locationShortLabel = computed(() => {
    switch (this.locationStatus()) {
      case 'locating':
        return 'Ubicando…';
      case 'ready': {
        const accuracy = this.userLocation()?.accuracy;
        return accuracy ? `Tú · ±${Math.round(accuracy)} m` : 'Tu ubicación';
      }
      case 'error':
        return 'Sin ubicación';
      default:
        return null;
    }
  });

  protected panelTransform(): string {
    this.panelLayoutTick();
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

    try {
      (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId);
    } catch {
      // Algunos navegadores rechazan la captura si el puntero ya terminó; el arrastre sigue funcionando.
    }
    // Mantener presionado el tirador muestra el aviso justo debajo: "hacia abajo para contraer"
    // con el panel abierto y "hacia arriba para desplegar" con el panel contraído. Se muestra antes
    // de medir el desplazamiento para que la parte visible del panel contraído incluya el aviso.
    this.sheetHintHolding = true;
    this.showSheetHint(this.panelExpanded() ? 'down' : 'up', false, null);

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

    if (this.panelExpanded() !== currentExpanded) {
      // Pequeña vibración al cambiar de posición (solo en dispositivos que la admiten).
      navigator.vibrate?.(8);
    }

    // Al soltar, el aviso se oculta tras un momento. Si el panel se acaba de abrir, el efecto de
    // apertura lo reemplaza por "Desliza hacia abajo para contraer" con su animación.
    this.sheetHintHolding = false;
    this.scheduleSheetHintHide(App.SHEET_HINT_RELEASE_HIDE_MS);
  }

  private onPanelExpandedChange(expanded: boolean): void {
    if (expanded && !this.wasPanelExpanded && !this.sheetHintHolding) {
      this.showSheetHint('down', true, App.SHEET_HINT_AUTO_HIDE_MS);
    }
    if (!expanded) {
      this.hideSheetHint();
    }
    this.wasPanelExpanded = expanded;
  }

  private showSheetHint(direction: 'down' | 'up', wobble: boolean, autoHideMs: number | null): void {
    this.clearSheetHintTimer();
    this.sheetHintDirection.set(direction);
    this.sheetHintWobble.set(wobble);
    this.sheetHintVisible.set(true);
    if (autoHideMs !== null) {
      this.scheduleSheetHintHide(autoHideMs);
    }
  }

  private scheduleSheetHintHide(delayMs: number): void {
    this.clearSheetHintTimer();
    this.sheetHintTimer = setTimeout(() => {
      if (!this.sheetHintHolding) {
        this.hideSheetHint();
      }
    }, delayMs);
  }

  private hideSheetHint(): void {
    this.clearSheetHintTimer();
    this.sheetHintVisible.set(false);
    this.sheetHintWobble.set(false);
  }

  private clearSheetHintTimer(): void {
    if (this.sheetHintTimer !== null) {
      clearTimeout(this.sheetHintTimer);
      this.sheetHintTimer = null;
    }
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
        this.stopsLoaded.set(true);
      },
      (error) => {
        console.error('[user-web] Error al leer paradas:', error);
        this.stopsLoaded.set(true);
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
        const receivedMs = Date.now();
        const locations = snapshot.docs
          .map((docSnapshot) => this.mapBusLocationDocument(docSnapshot.id, docSnapshot.data()))
          .filter((item): item is BusLiveLocation => item !== null);
        this.busLocations.set(locations);
        // Registro de latencia (solo con ?latencia=1): emisión del teléfono → dibujo en el mapa.
        if (this.latency.enabled && !snapshot.metadata.fromCache) {
          this.latency.record(locations, receivedMs);
        }
      },
      (error) => {
        console.error('[user-web] Error al leer ubicaciones activas:', error);
      },
    );

    // ETA calculado en el backend (Cloud Function calcularETA), modelo push.
    this.busEtasUnsubscribe = onSnapshot(
      this.busEtasCollection,
      (snapshot) => {
        const etas = new Map<string, BusEtaDocument>();
        snapshot.docs.forEach((docSnapshot) => {
          const eta = this.mapBusEtaDocument(docSnapshot.id, docSnapshot.data());
          etas.set(eta.busId, eta);
        });
        this.busEtas.set(etas);
      },
      (error) => {
        console.error('[user-web] Error al leer ETA de buses:', error);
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
    }).setView(this.mapCenter, FALLBACK_ZOOM);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(this.map);

    this.map.on('movestart zoomstart', () => {
      if (!this.suppressMapInteractionTracking) {
        this.hasUserInteractedWithMap = true;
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
        const location = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy || 0,
        };
        this.centerOnInitialUserLocation(location);
        this.userLocation.set(location);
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

  private centerOnInitialUserLocation(location: UserLocation): void {
    // Mientras no se haya aplicado la vista inicial, la ubicación se considera allí (applyInitialMapView).
    if (this.hasCenteredOnUserLocation || this.shouldAutoFitMap) {
      return;
    }

    this.hasCenteredOnUserLocation = true;
    if (!this.map || this.hasUserInteractedWithMap || this.selectedRoute()) {
      return;
    }

    // Solo se centra en el pasajero si está cerca de las rutas; si no, se conserva la zona de rutas.
    const view = chooseInitialView(this.getCatalogPoints(), location);
    if (view.kind !== 'user') {
      return;
    }

    this.suppressMapInteractionTracking = true;
    try {
      this.map.setView([view.center.lat, view.center.lng], view.zoom);
    } finally {
      this.suppressMapInteractionTracking = false;
    }
  }

  /** Puntos de todas las rutas registradas (trazados) y de las paradas: la zona donde opera el servicio. */
  private getCatalogPoints(): MapPoint[] {
    const routePoints = this.routes().flatMap((route) => this.getRoutePath(route));
    const stopPoints = this.stops().map((stop) => ({ lat: stop.latitude, lng: stop.longitude }));
    return [...routePoints, ...stopPoints];
  }

  /** Aplica la vista inicial cuando ya se conocen las rutas y las paradas. */
  private applyInitialMapView(): void {
    if (!this.map || this.loading() || !this.stopsLoaded()) {
      return;
    }

    const userLocation = this.userLocation();
    const view = chooseInitialView(this.getCatalogPoints(), userLocation);

    this.suppressMapInteractionTracking = true;
    try {
      if (view.kind === 'area') {
        const area = L.latLngBounds([view.area.south, view.area.west], [view.area.north, view.area.east]);
        this.map.fitBounds(area, { ...this.getMapFitBoundsOptions(), maxZoom: 15 });
      } else {
        this.map.setView([view.center.lat, view.center.lng], view.zoom);
      }
    } finally {
      this.suppressMapInteractionTracking = false;
    }

    this.shouldAutoFitMap = false;
    if (userLocation) {
      this.hasCenteredOnUserLocation = true;
    }
  }

  private renderMapContent(): void {
    if (!this.map) {
      return;
    }

    this.routeLayer.clearLayers();
    this.userLayer.clearLayers();

    const routesToDraw = this.mapRoutes();
    const selectedRoute = this.selectedRoute();
    const selectedStops = this.selectedStops();
    const visibleBusLocations = this.visibleBusLocations();
    const busesById = this.busesById();
    const routesById = this.routesById();
    const userLocation = this.userLocation();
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
        selectionBounds.extend([stop.latitude, stop.longitude]);
      });
    }

    const busStates: BusMarkerState[] = [];
    visibleBusLocations.forEach((location) => {
      const bus = busesById.get(location.busId);
      if (!bus) {
        return;
      }

      const freshnessMs = Date.now() - location.timestampMs;
      const freshness = this.mapBusFreshness(freshnessMs);
      const routeName = routesById.get(bus.routeId)?.name || (bus.routeId ? `Ruta ${bus.routeId}` : 'Sin ruta');

      busStates.push({
        busId: location.busId,
        lat: location.lat,
        lng: location.lng,
        timestampMs: location.timestampMs,
        iconColor: freshness.color,
        popupHtml: `
        <div class="stop-popup">
          <strong>Bus ${bus.plate || location.busId}</strong>
          <p>Ruta: ${routeName}</p>
          <p>Estado: ${freshness.label}</p>
          <p>Velocidad: ${Math.max(0, Math.round(location.speed * 3.6))} km/h</p>
          <p>Actualizado: ${new Date(location.timestampMs).toLocaleTimeString()}</p>
        </div>
      `,
      });
    });
    this.busMarkers.sync(busStates);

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

    }

    if (shouldFocusSelectedRoute) {
      if (selectionBounds.isValid()) {
        this.suppressMapInteractionTracking = true;
        this.map.fitBounds(selectionBounds, this.getMapFitBoundsOptions());
        this.suppressMapInteractionTracking = false;
        this.shouldAutoFitMap = false;
      }
      this.pendingFocusRouteId = null;
      return;
    }

    if (this.shouldAutoFitMap) {
      this.applyInitialMapView();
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

  /** ETA del bus solo si corresponde a la ruta consultada. */
  private getBusEta(busId: string, routeId: string): BusEtaDocument | null {
    // Prioridad: ETA del backend (Cloud Function). Respaldo: cálculo local en el navegador.
    const serverEta = this.busEtas().get(busId);
    if (serverEta && serverEta.routeId === routeId) {
      return serverEta;
    }
    const localEta = this.localBusEtas().get(busId);
    return localEta && localEta.routeId === routeId ? localEta : null;
  }

  private mapBusEtaDocument(id: string, data: Record<string, unknown>): BusEtaDocument {
    const rawStopEtas = data['etasParadas'];
    const stopEtas: Record<string, number> = {};
    if (rawStopEtas && typeof rawStopEtas === 'object') {
      Object.entries(rawStopEtas as Record<string, unknown>).forEach(([stopId, minutes]) => {
        if (typeof minutes === 'number' && Number.isFinite(minutes)) {
          stopEtas[stopId] = minutes;
        }
      });
    }

    return {
      busId: this.readString(data, ['busId']) || id,
      routeId: this.readString(data, ['rutaId']) || '',
      nextStopName: this.readString(data, ['proximaParadaNombre']) || 'Sin parada próxima',
      nextStopEtaMinutes: this.readNumber(data, ['etaProximaParadaMin']),
      stopEtas,
    };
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

    const bottomSheetElement = this.bottomSheet()?.nativeElement;
    if (!bottomSheetElement) {
      return fallbackPeekHeight;
    }

    // Móvil y escritorio: la parte visible se ajusta al contenido real del resumen (tirador,
    // título y rectángulos), así no se recorta ni ocupa más mapa del necesario.
    const hintHeight = this.getSheetHintHeight(bottomSheetElement);
    return this.getCollapsedPeekHeight(bottomSheetElement, fallbackPeekHeight) + hintHeight;
  }

  /**
   * Los rectángulos de próxima estación y tiempo de llegada se pliegan con animación al desplegar
   * el panel. Al contraerlo vuelven a aparecer, así que la parte visible se calcula con su altura
   * completa (y no con la que tienen a mitad de la animación).
   */
  private getHiddenStatsHeight(bottomSheetElement: HTMLElement): number {
    const wrap = bottomSheetElement.querySelector<HTMLElement>('.sheet-stats-wrap');
    const inner = wrap?.querySelector<HTMLElement>('.sheet-stats-inner');
    if (!wrap || !inner) {
      return 0;
    }
    return Math.max(0, inner.scrollHeight - wrap.getBoundingClientRect().height);
  }

  /**
   * Alto que ocupa el aviso del tirador cuando está visible. Con el panel contraído se suma a la
   * parte visible para que el aviso aparezca bajo el tirador sin tapar el resumen.
   */
  private getSheetHintHeight(bottomSheetElement: HTMLElement): number {
    if (!this.sheetHintVisible()) {
      return 0;
    }
    const contentHeight = bottomSheetElement.querySelector<HTMLElement>('.sheet-hint-inner')?.scrollHeight ?? 0;
    if (contentHeight <= 0) {
      return 0;
    }
    const gap = Number.parseFloat(window.getComputedStyle(bottomSheetElement).rowGap) || 0;
    return contentHeight + gap;
  }

  private getCollapsedPeekHeight(bottomSheetElement: HTMLElement, fallbackPeekHeight: number): number {
    const dragZoneHeight = bottomSheetElement.querySelector<HTMLElement>('.sheet-drag-zone')?.getBoundingClientRect().height ?? 0;
    const summaryHeight =
      (bottomSheetElement.querySelector<HTMLElement>('.sheet-summary')?.getBoundingClientRect().height ?? 0) +
      this.getHiddenStatsHeight(bottomSheetElement);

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
      // Se deja libre la franja de la barra superior y la del panel inferior, que flotan sobre el mapa.
      return {
        paddingTopLeft: [48, 150],
        paddingBottomRight: [48, this.getPanelPeekHeight() + 32],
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

  private updateViewportMode(): void {
    const nextMode = window.innerWidth >= this.desktopBreakpoint ? 'desktop' : 'mobile';
    this.viewportMode.set(nextMode);
  }
}
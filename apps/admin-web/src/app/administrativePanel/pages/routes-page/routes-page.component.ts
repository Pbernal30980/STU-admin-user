import { CommonModule } from '@angular/common';
import { MapRegionService } from '../../services/map-region.service';
import { AfterViewInit, Component, computed, ElementRef, effect, inject, OnDestroy, signal, viewChild } from '@angular/core';
import * as L from 'leaflet';
import type { Form, RoutePathPoint, Routes, Stops } from '../../interfaces/models.interface';
import { HeaderComponent } from "../../components/header/header.component";
import { ShowFormComponent } from "../../../shared/showForm/showForm.component";
import { GtuRoutesService } from '../../services/gtu-routes.service';

@Component({
  standalone: true,
  selector: 'app-routes-page',
  imports: [CommonModule, HeaderComponent, ShowFormComponent],
  templateUrl: './routes-page.component.html',
})
export default class RoutesPageComponent implements AfterViewInit, OnDestroy {
  service = inject(GtuRoutesService);
  valueEditItem = computed(() => this.service.routeToEdit());
  selectedRoute = computed(() => this.service.routeSelected());
  selectedRouteId = computed(() => this.selectedRoute()?.id ?? this.valueEditItem()?.id ?? null);
  isEditing = computed(() => this.valueEditItem() ? true : false);
  generationMessage = signal<string | null>(null);
  isLoading = computed(() => this.service.isGeneratingRoute());
  isRouteFormVisible = signal(false);
  mapContainer = viewChild.required<ElementRef<HTMLDivElement>>('routeMapContainer');

  orderedStops = computed(() => this.service.stopsService.stopsSelected());
  currentPathPreview = computed(() => this.service.currentPathPreview());
  currentMapPath = computed<RoutePathPoint[]>(() => {
    const preview = this.currentPathPreview();
    const selectedRoute = this.selectedRoute();
    const route = this.valueEditItem();

    if (preview.length > 0) {
      return preview;
    }

    if (selectedRoute?.pathCoordinates?.length) {
      return selectedRoute.pathCoordinates;
    }

    return route?.pathCoordinates ?? [];
  });

  canGenerateRoute = computed(() => {
    const stops = this.orderedStops();
    return stops.length >= 2 && stops.every((stop) => Number.isFinite(stop.latitude) && Number.isFinite(stop.longitude));
  });

  private map: L.Map | null = null;
  private readonly mapRegion = inject(MapRegionService);
  // Centro dinámico: región del administrador (sin marcador de ubicación). Ver MapRegionService.
  private mapCenter: [number, number] = this.mapRegion.initialCenter();
  private readonly mapLayer = L.layerGroup();

  constructor() {
    effect(() => {
      this.currentMapPath();
      this.orderedStops();
      this.selectedRouteId();
      this.isRouteFormVisible();

      if (!this.map) {
        return;
      }

      this.map.invalidateSize();
      this.renderRouteMap();
    });
  }

  ngAfterViewInit(): void {
    this.initMap();
  }

  ngOnDestroy(): void {
    this.mapLayer.clearLayers();

    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }

  routeForm = computed<Form[]>(() => {
    const route = this.valueEditItem();
    return [
      {
        title: 'Nombre de la ruta',
        type: 'text',
        id: 'name',
        value: signal(route ? route.name : ''),
        error: signal(null),
        validation: (val: string | number) => {
          const str = typeof val === 'string' ? val : String(val);
          return str.trim() === '' ? 'El nombre de la ruta es obligatorio' : null;
        }
      },
      {
        title: 'Descripción',
        type: 'text',
        id: 'description',
        value: signal(route ? route.description : ''),
        error: signal(null),
        validation: (val: string | number) => {
          const str = typeof val === 'string' ? val : String(val);
          return str.trim() === '' ? 'La descripción es obligatoria' : null;
        }
      },
      {
        title: 'Horario de inicio',
        type: 'time',
        id: 'startTime',
        value: signal(route ? route.startTime.slice(0, 5) : ''),
        error: signal(null),
        validation: (val: string | number) => {
          const str = typeof val === 'string' ? val : String(val);
          return str.trim() === '' ? 'El horario de inicio es obligatorio' : null;
        },
        step: '60'
      },
      {
        title: 'Horario de Finalización',
        type: 'time',
        id: 'endTime',
        value: signal(route ? route.endTime.slice(0, 5) : ''),
        error: signal(null),
        validation: (val: string | number) => {
          const str = typeof val === 'string' ? val : String(val);
          return str.trim() === '' ? 'El horario de finalización es obligatorio' : null;
        },
        step: '60'
      }
    ];
  });

  onDeleteItem(id: string | number) {
    this.service.deleteRoute(id.toString());
  }

  onEditItem(route: any) {
    this.service.routeSelectedToEdit(route);
  }

  onCreateItem(formData: Record<string, string>) {
    this.service.createRoute(formData);
  }

  moveStopUp(index: number) {
    this.service.stopsService.moveStopSelectedUp(index);
  }

  moveStopDown(index: number) {
    this.service.stopsService.moveStopSelectedDown(index);
  }

  trackByStopId(index: number, stop: { id?: string | null }) {
    return stop.id ?? index;
  }

  routeStatusLabel(): string {
    if (this.service.currentPathPreview().length > 0) {
      return 'Lista';
    }

    const status = this.valueEditItem()?.status ?? 'draft';

    switch (status) {
      case 'generating':
        return 'Generando';
      case 'ready':
        return 'Lista';
      case 'stale':
        return 'Requiere regeneración';
      case 'error':
        return 'Error';
      default:
        return 'Borrador';
    }
  }

  async onGenerateRoute() {
    if (!this.canGenerateRoute()) {
      this.generationMessage.set('Selecciona al menos dos paradas válidas antes de generar el recorrido.');
      return;
    }

    this.generationMessage.set('Generando recorrido real con OSRM...');

    try {
      const result = await this.service.generateRoutePath(this.orderedStops());
      this.generationMessage.set(
        `Recorrido generado correctamente. Distancia: ${Math.round(result.pathMeta.distanceMeters)} m.`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo generar el recorrido.';
      this.generationMessage.set(message);
    }
  }

  trackByRouteId(index: number, route: Routes): string {
    return route.id ?? String(index);
  }

  selectRoute(route: Routes) {
    this.service.routeSelectedToEdit(route);
  }

  private initMap(): void {
    if (this.map) {
      return;
    }

    const mapHost = this.mapContainer().nativeElement;
    this.map = L.map(mapHost, {
      zoomControl: true,
      attributionControl: false,
      preferCanvas: true,
    }).setView(this.mapCenter, 14);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(this.map);

    this.mapLayer.addTo(this.map);
    this.renderRouteMap();

    void this.mapRegion.resolveCenter().then((center) => {
      this.mapCenter = center;
      // Solo recentra si no hay una ruta dibujada.
      this.map?.invalidateSize();
      this.renderRouteMap();
    });
  }

  private renderRouteMap(): void {
    if (!this.map) {
      return;
    }

    this.mapLayer.clearLayers();

    const routeStops = this.orderedStops();
    const routePath = this.currentMapPath();
    const bounds = L.latLngBounds([]);

    routeStops.forEach((stop, index) => {
      L.marker([stop.latitude, stop.longitude], {
        icon: L.divIcon({
          className: 'route-stop-marker',
          html: `
            <div class="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-emerald-500 text-xs font-bold text-white shadow-lg shadow-emerald-500/30">
              ${index + 1}
            </div>
          `,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
      })
        .bindPopup(`<strong>${stop.name}</strong><p>${stop.description || 'Parada de la ruta'}</p>`)
        .addTo(this.mapLayer);

      bounds.extend([stop.latitude, stop.longitude]);
    });

    if (routePath.length > 0) {
      const routeCoordinates = routePath.map((point): [number, number] => [point.lat, point.lng]);

      L.polyline(routeCoordinates, {
        color: '#2563eb',
        weight: 5,
        opacity: 0.9,
        lineJoin: 'round',
      }).addTo(this.mapLayer);

      routeCoordinates.forEach((point) => bounds.extend(point));
    }

    if (bounds.isValid()) {
      this.map.fitBounds(bounds, { padding: [36, 36] });
      return;
    }

    // Sin animación: el centrado no depende de requestAnimationFrame (pestañas en segundo plano).
    this.map.setView(this.mapCenter, 14, { animate: false });
  }
}

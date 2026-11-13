import { Injectable, signal, inject, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { Routes, Neighborhood, Stops, RoutePathMeta, RoutePathPoint, RouteState } from '../interfaces/models.interface';
import { GtuNeighborhoodsService } from './gtu-neighborhoods.service';
import { GtuStopsService } from './gtu-stops.service';
import { GtuNotificationService } from './gtu-notification.service';
import { Firestore, collection, addDoc, deleteDoc, doc, updateDoc, onSnapshot } from '@angular/fire/firestore';

/**
 * Servicio central para la administración de rutas del panel web.
 * Coordina la lectura desde Firestore, la preparación de recorridos y la generación
 * de previews geométricos para que el editor de rutas pueda trabajar con datos consistentes.
 */
@Injectable({ providedIn: 'root' })
export class GtuRoutesService {
  private readonly injector = inject(EnvironmentInjector);

  /** Ejecuta una llamada de AngularFire dentro del contexto de inyección (evita advertencias de zona). */
  private inFirebaseContext<T>(call: () => T): T {
    return runInInjectionContext(this.injector, call);
  }

  neighborhoodsService = inject(GtuNeighborhoodsService);
  stopsService = inject(GtuStopsService);
  private firestore = inject(Firestore);
  private notificationService = inject(GtuNotificationService);
  private routesCollection = collection(this.firestore, 'Rutas');

  routes = signal<Routes[]>([]);
  routeToEdit = signal<Routes | null>(null);
  routeSelected = signal<Routes | null>(null);
  isGeneratingRoute = signal(false);
  currentPathPreview = signal<RoutePathPoint[]>([]);
  currentPathMeta = signal<RoutePathMeta | null>(null);

  constructor() {
    this.loadRoutes();
  }

  mapRecordFormToRoute(formValues: Record<string, string>): Routes {
    const currentRoute = this.routeToEdit();
    const stopIdsOrdered = this.stopsService.stopsSelected()
      .filter((stop): stop is Stops => !!stop && typeof stop.id === 'string')
      .map((stop) => stop.id) as string[];
    const neighborhoodIds = this.neighborhoodsService.neighborhoodsSelected()
      .filter((neighborhood): neighborhood is Neighborhood => !!neighborhood && typeof neighborhood.id === 'string')
      .map((neighborhood) => neighborhood.id) as string[];

    return {
      id: currentRoute?.id || undefined,
      name: formValues['name'],
      description: formValues['description'],
      startTime: formValues['startTime'],
      endTime: formValues['endTime'],
      neighborhoodIds,
      stopIdsOrdered,
      pathCoordinates: this.currentPathPreview(),
      pathMeta: this.currentPathMeta(),
      status: this.currentPathPreview().length > 0 ? 'ready' : (currentRoute?.status ?? 'draft'),
      isActive: currentRoute?.isActive ?? true,
      createdAt: currentRoute?.createdAt ?? null,
      updatedAt: currentRoute?.updatedAt ?? null,
      neighborhoods: neighborhoodIds,
      stops: stopIdsOrdered,
    };
  }

  private getSelectedStops(): Stops[] {
    return this.stopsService.stopsSelected()
      .filter((stop): stop is Stops => !!stop && typeof stop.id === 'string');
  }

  private clearPathPreview() {
    this.currentPathPreview.set([]);
    this.currentPathMeta.set(null);
  }

  private async ensureRoutePathPreview(stops: Stops[]) {
    const selectedStopIds = stops
      .map((stop) => stop.id)
      .filter((stopId): stopId is string => typeof stopId === 'string');
    const previewMeta = this.currentPathMeta();
    const previewMatches =
      this.currentPathPreview().length > 0 &&
      !!previewMeta &&
      this.areStringArraysEqual(previewMeta.sourceStopIds, selectedStopIds);

    if (!previewMatches) {
      await this.generateRoutePath(stops);
    }
  }

  private areStringArraysEqual(left: string[], right: string[]): boolean {
    if (left.length !== right.length) {
      return false;
    }

    return left.every((value, index) => value === right[index]);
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

  private mapPathCoordinates(data: Record<string, unknown>): RoutePathPoint[] {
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
        const latitude = Number(rawPoint['lat'] ?? rawPoint['latitude']);
        const longitude = Number(rawPoint['lng'] ?? rawPoint['longitude']);

        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          return null;
        }

        return { lat: latitude, lng: longitude };
      })
      .filter((item): item is RoutePathPoint => item !== null);
  }

  private mapPathMeta(data: Record<string, unknown>): RoutePathMeta | null {
    const source = data['CaminoMeta'] ?? data['pathMeta'];

    if (!source || typeof source !== 'object') {
      return null;
    }

    const meta = source as Record<string, unknown>;

    return {
      provider: 'osrm',
      profile: 'driving',
      generatedAt: typeof meta['generatedAt'] === 'string' ? meta['generatedAt'] : null,
      distanceMeters: typeof meta['distanceMeters'] === 'number' ? meta['distanceMeters'] : null,
      durationSeconds: typeof meta['durationSeconds'] === 'number' ? meta['durationSeconds'] : null,
      sourceStopIds: Array.isArray(meta['sourceStopIds'])
        ? meta['sourceStopIds'].filter((item): item is string => typeof item === 'string')
        : [],
      sourceVersion: typeof meta['sourceVersion'] === 'number' ? meta['sourceVersion'] : 1,
      errorMessage: typeof meta['errorMessage'] === 'string' ? meta['errorMessage'] : null,
    };
  }

  private mapRouteStatus(data: Record<string, unknown>, pathCoordinates: RoutePathPoint[]): RouteState {
    const rawStatus = data['Estado'] ?? data['status'];

    if (typeof rawStatus === 'string') {
      const normalized = rawStatus.trim().toLowerCase();
      if (['draft', 'generating', 'ready', 'stale', 'error'].includes(normalized)) {
        return normalized as RouteState;
      }
    }

    return pathCoordinates.length > 0 ? 'ready' : 'draft';
  }

  loadRoutes() {
    onSnapshot(this.routesCollection, (snapshot) => {
      const mappedRoutes: Routes[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const neighborhoodIds = this.readStringArray(data, ['Barrios', 'neighborhoodIds', 'neighborhoods']);
        const stopIdsOrdered = this.readStringArray(data, ['ParadasOrdenadas', 'Paradas', 'stopIdsOrdered', 'stops']);
        const pathCoordinates = this.mapPathCoordinates(data);
        const pathMeta = this.mapPathMeta(data);

        return {
          id: docSnap.id,
          name: data['Nombre'] || 'Ruta sin nombre',
          description: data['Descripcion'] || '',
          startTime: data['HoraInicio'] || '',
          endTime: data['HoraFin'] || '',
          neighborhoodIds,
          stopIdsOrdered,
          pathCoordinates,
          pathMeta,
          status: this.mapRouteStatus(data, pathCoordinates),
          isActive: this.readBoolean(data, ['Activa', 'isActive', 'active'], true),
          createdAt: this.readString(data, ['CreadoEn', 'createdAt', 'created_at']),
          updatedAt: this.readString(data, ['ActualizadoEn', 'updatedAt', 'updated_at']),
          neighborhoods: neighborhoodIds,
          stops: stopIdsOrdered,
        };
      });

      this.routes.set(mappedRoutes);
    }, (error) => {
      console.error('[GtuRoutesService] Error al leer rutas:', error);
    });
  }

  addRoute(route: Routes) {
    this.routeSelected.set(route);
  }

  async createRoute(form: Record<string, string>) {
    return this.saveRoute(form);
  }

  async saveRoute(form: Record<string, string>) {
    const selectedStops = this.getSelectedStops();
    await this.ensureRoutePathPreview(selectedStops);
    const route = this.mapRecordFormToRoute(form);
    const now = new Date().toISOString();

    const newRoute = {
      Nombre: route.name,
      Descripcion: route.description,
      Barrios: route.neighborhoodIds,
      Paradas: route.stopIdsOrdered,
      ParadasOrdenadas: route.stopIdsOrdered,
      Camino: route.pathCoordinates,
      CaminoMeta: route.pathMeta,
      Estado: 'ready',
      Activa: route.isActive,
      HoraInicio: route.startTime,
      HoraFin: route.endTime,
      CreadoEn: route.createdAt ?? now,
      ActualizadoEn: now,
    };

    try {
      await this.inFirebaseContext(() => addDoc(this.routesCollection, newRoute));
      console.info('[GtuRoutesService] Ruta creada exitosamente');
      this.notificationService.logChange('CREATE', `Se creó la ruta "${route.name}"`);

      this.clearRouteEditorState();
    } catch (error) {
      console.error('[GtuRoutesService] Error al crear ruta:', error);
      throw error;
    }
  }

  async deleteRoute(id: string | number) {
    const routeObj = this.routes().find((route) => route.id?.toString() === id.toString());
    const routeName = routeObj ? routeObj.name : `con ID ${id}`;

    try {
      const routeDocRef = doc(this.firestore, `Rutas/${id.toString()}`);
      await this.inFirebaseContext(() => deleteDoc(routeDocRef));
      console.info('[GtuRoutesService] Ruta eliminada exitosamente');
      this.notificationService.logChange('DELETE', `Se eliminó la ruta "${routeName}"`);
    } catch (error) {
      console.error('[GtuRoutesService] Error al eliminar ruta:', error);
    }
  }

  routeSelectedToEdit(route: Routes) {
    this.routeToEdit.set(route);

    this.neighborhoodsService.neighborhoodsSelected.set(
      this.neighborhoodsService.neighborhoods().filter((neighborhood) =>
        (route.neighborhoodIds?.length ? route.neighborhoodIds : route.neighborhoods).some((item) => item === neighborhood.id)
      )
    );

    const orderedStopIds = route.stopIdsOrdered?.length ? route.stopIdsOrdered : route.stops;
    const stopsById = new Map(this.stopsService.stops().map((stop) => [stop.id, stop]));
    const orderedStops = orderedStopIds
      .map((stopId) => stopsById.get(stopId))
      .filter((stop): stop is Stops => Boolean(stop));

    this.stopsService.setStopsSelected(orderedStops);
    this.currentPathPreview.set(route.pathCoordinates ?? []);
    this.currentPathMeta.set(
      route.pathMeta
        ? {
            ...route.pathMeta,
            sourceStopIds: route.pathMeta.sourceStopIds.length > 0 ? route.pathMeta.sourceStopIds : orderedStopIds,
          }
        : null
    );
  }

  async editRoute(form: Record<string, string>) {
    const selectedStops = this.getSelectedStops();
    await this.ensureRoutePathPreview(selectedStops);
    const route = this.mapRecordFormToRoute(form);

    if (!route.id) return;

    const routeData = {
      Nombre: route.name,
      Descripcion: route.description,
      Barrios: route.neighborhoodIds,
      Paradas: route.stopIdsOrdered,
      ParadasOrdenadas: route.stopIdsOrdered,
      Camino: route.pathCoordinates,
      CaminoMeta: route.pathMeta,
      Estado: 'ready',
      Activa: route.isActive,
      HoraInicio: route.startTime,
      HoraFin: route.endTime,
      CreadoEn: route.createdAt ?? new Date().toISOString(),
      ActualizadoEn: new Date().toISOString(),
    };

    try {
      const routeDocRef = doc(this.firestore, `Rutas/${route.id}`);
      await this.inFirebaseContext(() => updateDoc(routeDocRef, routeData));
      console.info('[GtuRoutesService] Ruta actualizada exitosamente');
      this.notificationService.logChange('EDIT', `Se actualizó la ruta "${route.name}"`);

      this.clearRouteEditorState();
    } catch (error) {
      console.error('[GtuRoutesService] Error al actualizar ruta:', error);
      throw error;
    }
  }

  clearRouteSelected() {
    this.routeSelected.set(null);
  }

  clearRouteEditorState() {
    this.routeToEdit.set(null);
    this.neighborhoodsService.neighborhoodsSelected.set([]);
    this.stopsService.stopsSelected.set([]);
    this.clearPathPreview();
  }

  /**
   * Genera una vista previa del recorrido de una ruta basada en las paradas seleccionadas.
   * Utiliza OSRM para obtener una geometría de ruta compatible con Leaflet y la almacena
   * en el estado del editor para su posterior persistencia en Firestore.
   */
  async generateRoutePath(stops: Stops[]) {
    if (stops.length < 2) {
      throw new Error('La ruta necesita al menos dos paradas.');
    }

    this.isGeneratingRoute.set(true);

    try {
      const coordinatesQuery = stops
        .map((stop) => `${stop.longitude},${stop.latitude}`)
        .join(';');

      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordinatesQuery}?overview=full&geometries=geojson`;
      const response = await fetch(osrmUrl);

      if (!response.ok) {
        throw new Error(`OSRM respondió con estado ${response.status}.`);
      }

      const osrmData = await response.json() as {
        routes?: Array<{
          geometry?: { coordinates?: [number, number][] };
          distance?: number;
          duration?: number;
        }>;
      };

      const firstRoute = osrmData.routes?.[0];
      const osrmCoordinates = firstRoute?.geometry?.coordinates;

      if (!firstRoute || !Array.isArray(osrmCoordinates) || osrmCoordinates.length === 0) {
        throw new Error('OSRM no devolvió una geometría válida.');
      }

      const pathCoordinates = this.mapGeoJsonToLeafletPath(osrmCoordinates);
      const pathMeta = {
        provider: 'osrm' as const,
        profile: 'driving' as const,
        generatedAt: new Date().toISOString(),
        distanceMeters: firstRoute.distance ?? 0,
        durationSeconds: firstRoute.duration ?? 0,
        sourceStopIds: stops
          .map((stop) => stop.id)
          .filter((stopId): stopId is string => typeof stopId === 'string'),
        sourceVersion: 1,
        errorMessage: null,
      };

      this.currentPathPreview.set(pathCoordinates);
      this.currentPathMeta.set(pathMeta);

      this.notificationService.logChange('EDIT', 'Se generó el recorrido de la ruta');

      return {
        pathCoordinates,
        pathMeta,
      };
    } finally {
      this.isGeneratingRoute.set(false);
    }
  }

  private mapGeoJsonToLeafletPath(coordinates: [number, number][]): RoutePathPoint[] {
    return coordinates.map(([longitude, latitude]) => ({ lat: latitude, lng: longitude }));
  }
}
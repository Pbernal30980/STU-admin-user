import { WritableSignal } from "@angular/core";

export type RouteState = 'draft' | 'generating' | 'ready' | 'stale' | 'error';

export interface RoutePathPoint {
  lat: number;
  lng: number;
}

export interface RoutePathMeta {
  provider: 'osrm';
  profile: 'driving';
  generatedAt: string | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  sourceStopIds: string[];
  sourceVersion: number;
  errorMessage: string | null;
}

export interface MenuOption {
  label: string;
  route: string;
  icon: string;
  style?: string;
}

export interface Form {
  title: string;
  id: string,
  type: 'text' | 'number' | 'email' | 'password' | 'checkbox' |
  'time' | 'tel' | 'date';
  value: WritableSignal<string>;
  validation?: (value: string) => string | null;
  error?: WritableSignal<string | null>;
  step?: string;
}

export interface Neighborhood {
  id: string;
  name: string;
}

export interface Stops {
  id?: string;
  name: string;
  description: string;
  neighborhoodId: string;
  latitude: number;
  longitude: number;
}

export interface Location{
  id: number;
  name: string;
  latitude: number;
  longitude: number;
}

export interface Routes {
  id?: string; // <-- Cambiar number por string
  name: string;
  description: string;
  startTime: string,
  endTime: string,
  neighborhoodIds: string[];
  stopIdsOrdered: string[];
  pathCoordinates: RoutePathPoint[];
  pathMeta: RoutePathMeta | null;
  status: RouteState;
  isActive: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
  neighborhoods: string[];
  stops: string[];
}

export interface SearchType{
  name: string;
  type: 'ruta' | 'parada';
}


export interface LoginForm{
  email? : string;
  password?: string;
}


export interface User{
  id?: string; // <-- Cambia number por string, y ponle el ? por si es opcional al crearlo
  name: string;
  email: string;
  password: string;
  role: string;
  status: string;
}

export interface Bus {
  id?: string;
  plate: string;
  model: string;
  capacity: number;
  isActive: boolean;
  routeId?: string;
  driverId?: string;
  year?: number;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface AssignDriver{
  id? : string;
  driverId: string;
  routeId: string;
  busId: string;
  isActive: boolean;
  assignedAt?: string | null;
}

import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import {
  Auth,
} from '@angular/fire/auth';
import {
  Firestore,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  writeBatch,
} from '@angular/fire/firestore';
import { createUserWithEmailAndPassword, deleteUser, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { initializeApp } from 'firebase/app';
import { GtuNotificationService } from './gtu-notification.service';
import { GtuUsersService } from './gtu-users.service';

jest.mock('@angular/fire/firestore', () => ({
  Firestore: class {},
  collection: jest.fn(() => 'users-collection-ref'),
  deleteDoc: jest.fn(),
  doc: jest.fn((_firestore: unknown, path: string) => ({ path })),
  getDoc: jest.fn(),
  onSnapshot: jest.fn(),
  setDoc: jest.fn(),
  writeBatch: jest.fn(),
}));

jest.mock('firebase/app', () => ({
  initializeApp: jest.fn(() => ({ appName: 'admin-user-creation' })),
}));

jest.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: jest.fn(),
  deleteUser: jest.fn(),
  getAuth: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
}));

describe('GtuUsersService', () => {
  const signOut = jest.fn();
  const mockNotificationService = {
    logChange: jest.fn(),
    notifications: signal([]),
  };

  const mockAuth = {
    currentUser: { uid: 'admin-uid' },
  };

  beforeEach(() => {
    jest.clearAllMocks();

    (initializeApp as jest.Mock).mockReturnValue({ appName: 'admin-user-creation' });
    (getAuth as jest.Mock).mockReturnValue({ signOut });

    (onSnapshot as jest.Mock).mockImplementation((_, next: (snapshot: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => void) => {
      next({
        docs: [
          {
            id: 'u-admin',
            data: () => ({ Nombre: 'Admin Uno', Correo: 'admin@gtu.com', Contrasena: '123456', Rol: 'ADMIN' }),
          },
          {
            id: 'u-driver',
            data: () => ({ Nombre: 'Conductor Uno', Correo: 'driver@gtu.com', Contrasena: '123456', Rol: 'CONDUCTOR' }),
          },
        ],
      });
      return () => undefined;
    });

    (writeBatch as jest.Mock).mockReturnValue({
      delete: jest.fn(),
      update: jest.fn(),
      commit: jest.fn().mockResolvedValue(undefined),
    });

    TestBed.configureTestingModule({
      providers: [
        GtuUsersService,
        { provide: Firestore, useValue: {} },
        { provide: Auth, useValue: mockAuth },
        { provide: GtuNotificationService, useValue: mockNotificationService },
      ],
    });
  });

  it('should map users from realtime listener and keep only drivers in userDriver', () => {
    const service = TestBed.inject(GtuUsersService);

    expect(service.users().length).toBe(2);
    expect(service.users()[0].role).toBe('ADMIN');
    expect(service.userDriver()).toEqual([
      {
        id: 'u-driver',
        name: 'Conductor Uno',
        email: 'driver@gtu.com',
        password: '123456',
        role: 'DRIVER',
        status: 'ACTIVE',
      },
    ]);
  });

  it('should throw when password is shorter than 6 chars', async () => {
    const service = TestBed.inject(GtuUsersService);

    await expect(
      service.createUser({
        name: 'Juan',
        lastname: 'Perez',
        role: 'driver',
        password: '123',
      })
    ).rejects.toThrow('La contraseña es obligatoria y debe tener al menos 6 caracteres');

    expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
  });

  it('should throw when there is no admin session', async () => {
    const service = TestBed.inject(GtuUsersService);
    (service as any).auth.currentUser = null;

    await expect(
      service.createUser({
        name: 'Juan',
        lastname: 'Perez',
        role: 'driver',
        password: '123456',
      })
    ).rejects.toThrow('No hay una sesión de administrador activa');
  });

  it('should block deletion for protected superuser email', async () => {
    const service = TestBed.inject(GtuUsersService);
    service.users.set([
      {
        id: 'u-root',
        name: 'Super User',
        email: 'pedro.bernal@correounivalle.edu.co',
        password: '123456',
        role: 'ADMIN',
        status: 'ACTIVE',
      },
    ]);

    await service.deleteUser('u-root');

    expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
    expect(writeBatch).not.toHaveBeenCalled();
  });

  it('should delete auth account and firestore user doc for a regular user', async () => {
    const service = TestBed.inject(GtuUsersService);
    service.users.set([
      {
        id: 'u-1',
        name: 'Driver A',
        email: 'driver.a@gtu.com',
        password: '123456',
        role: 'DRIVER',
        status: 'ACTIVE',
      },
    ]);

    const batchDelete = jest.fn();
    const batchUpdate = jest.fn();
    const batchCommit = jest.fn().mockResolvedValue(undefined);
    (writeBatch as jest.Mock).mockReturnValue({
      delete: batchDelete,
      update: batchUpdate,
      commit: batchCommit,
    });

    (signInWithEmailAndPassword as jest.Mock).mockResolvedValue({ user: { uid: 'u-1' } });
    (deleteUser as jest.Mock).mockResolvedValue(undefined);
    (getDoc as jest.Mock).mockResolvedValue({
      exists: () => false,
      data: () => ({}),
    });

    await service.deleteUser('u-1');

    expect(doc).toHaveBeenCalledWith({}, 'Asignaciones/u-1');
    expect(doc).toHaveBeenCalledWith({}, 'Usuarios/u-1');
    expect(batchDelete).toHaveBeenCalledWith({ path: 'Usuarios/u-1' });
    expect(batchCommit).toHaveBeenCalled();
    expect(mockNotificationService.logChange).toHaveBeenCalledWith('DELETE', 'Se eliminó el usuario "Driver A"');
  });
});

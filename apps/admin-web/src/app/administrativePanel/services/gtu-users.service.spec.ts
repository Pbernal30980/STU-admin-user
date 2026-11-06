import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import {
  Auth,
} from '@angular/fire/auth';
import { Functions, httpsCallable } from '@angular/fire/functions';
import {
  Firestore,
  doc,
  onSnapshot,
  setDoc,
} from '@angular/fire/firestore';
import { createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { environment } from '../../../environments/environment';
import { initializeApp } from 'firebase/app';
import { GtuNotificationService } from './gtu-notification.service';
import { GtuUsersService } from './gtu-users.service';

jest.mock('@angular/fire/firestore', () => ({
  Firestore: class {},
  collection: jest.fn(() => 'users-collection-ref'),
  doc: jest.fn((_firestore: unknown, ...pathSegments: string[]) => ({ path: pathSegments.join('/') })),
  onSnapshot: jest.fn(),
  setDoc: jest.fn(),
}));

jest.mock('@angular/fire/functions', () => ({
  Functions: class {},
  httpsCallable: jest.fn(() => jest.fn().mockResolvedValue({ data: { success: true } })),
}));

jest.mock('firebase/app', () => ({
  initializeApp: jest.fn(() => ({ appName: 'admin-user-creation' })),
}));

jest.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: jest.fn(),
  getAuth: jest.fn(),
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

  const originalServerAccountManagement = environment.serverAccountManagement;

  afterEach(() => {
    environment.serverAccountManagement = originalServerAccountManagement;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    environment.serverAccountManagement = false;

    mockAuth.currentUser = { uid: 'admin-uid' };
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

    TestBed.configureTestingModule({
      providers: [
        GtuUsersService,
        { provide: Firestore, useValue: {} },
        { provide: Auth, useValue: mockAuth },
        { provide: Functions, useValue: {} },
        { provide: GtuNotificationService, useValue: mockNotificationService },
      ],
    });
  });

  it('should map users from realtime listener and keep only drivers in userDriver', () => {
    const service = TestBed.inject(GtuUsersService);

    expect(service.users().length).toBe(2);
    expect(service.users()[0].role).toBe('ADMIN');
    expect(service.users()[1]).not.toHaveProperty('password');
    expect(service.userDriver()).toEqual([
      {
        id: 'u-driver',
        name: 'Conductor Uno',
        email: 'driver@gtu.com',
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

  it('should create drivers with an @stu.com email address', async () => {
    const service = TestBed.inject(GtuUsersService);
    const createdUser = { uid: 'new-driver-uid', delete: jest.fn() };
    (createUserWithEmailAndPassword as jest.Mock).mockResolvedValue({ user: createdUser });
    (setDoc as jest.Mock).mockResolvedValue(undefined);

    await service.createUser({
      name: 'Juan',
      lastname: 'Perez',
      role: 'DRIVER',
      password: '123456',
    });

    expect(createUserWithEmailAndPassword).toHaveBeenCalledWith(
      expect.anything(),
      'juan.perez@stu.com',
      '123456'
    );
    expect(setDoc).toHaveBeenCalledWith(
      { path: 'Usuarios/new-driver-uid' },
      expect.objectContaining({ Correo: 'juan.perez@stu.com', Rol: 'DRIVER' })
    );
    expect((setDoc as jest.Mock).mock.calls[0][1]).not.toHaveProperty('Contrasena');
  });

  it('should report an existing email without signing in to that account', async () => {
    const service = TestBed.inject(GtuUsersService);
    (createUserWithEmailAndPassword as jest.Mock).mockRejectedValue({ code: 'auth/email-already-in-use' });

    await expect(
      service.createUser({ name: 'Juan', lastname: 'Perez', role: 'DRIVER', password: '123456' })
    ).rejects.toThrow('Ya existe una cuenta con ese correo.');
    expect(setDoc).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalled();
  });

  it('should create accounts through the createUserAccount callable when server management is enabled', async () => {
    environment.serverAccountManagement = true;
    const service = TestBed.inject(GtuUsersService);

    await service.createUser({ name: 'Juan', lastname: 'Perez', role: 'DRIVER', password: '123456' });

    expect(httpsCallable).toHaveBeenCalledWith({}, 'createUserAccount');
    expect((httpsCallable as jest.Mock).mock.results[0].value).toHaveBeenCalledWith({
      fullName: 'Juan Perez',
      email: 'juan.perez@stu.com',
      password: '123456',
      role: 'conductor',
    });
    expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
    expect(mockNotificationService.logChange).toHaveBeenCalledWith('CREATE', 'Se creó el usuario "Juan Perez" como Conductor');
  });

  it('should translate already-exists from the server callable', async () => {
    environment.serverAccountManagement = true;
    (httpsCallable as jest.Mock).mockReturnValueOnce(jest.fn().mockRejectedValue({ code: 'functions/already-exists' }));
    const service = TestBed.inject(GtuUsersService);

    await expect(
      service.createUser({ name: 'Ana', lastname: 'Ruiz', role: 'ADMIN', email: 'ana@stu.com', password: '123456' })
    ).rejects.toThrow('Ya existe una cuenta con ese correo.');
  });

  it('should delegate protected account deletion to the server', async () => {
    const service = TestBed.inject(GtuUsersService);
    service.users.set([
      {
        id: 'u-root',
        name: 'Super User',
        email: 'pedro.bernal@correounivalle.edu.co',
        role: 'ADMIN',
        status: 'ACTIVE',
      },
    ]);

    await service.deleteUser('u-root');

    expect(httpsCallable).toHaveBeenCalledWith({}, 'manageUserAccount');
    expect((httpsCallable as jest.Mock).mock.results[0].value).toHaveBeenCalledWith({
      action: 'deleteUser',
      userId: 'u-root',
    });
  });

  it('should delegate user deletion to the server callable', async () => {
    const service = TestBed.inject(GtuUsersService);
    service.users.set([
      {
        id: 'u-1',
        name: 'Driver A',
        email: 'driver.a@gtu.com',
        role: 'DRIVER',
        status: 'ACTIVE',
      },
    ]);

    await service.deleteUser('u-1');

    expect(httpsCallable).toHaveBeenCalledWith({}, 'manageUserAccount');
    expect((httpsCallable as jest.Mock).mock.results[0].value).toHaveBeenCalledWith({
      action: 'deleteUser',
      userId: 'u-1',
    });
    expect(mockNotificationService.logChange).toHaveBeenCalledWith('DELETE', 'Se eliminó el usuario "Driver A"');
  });

  it('should request a driver password change through the server callable', async () => {
    const service = TestBed.inject(GtuUsersService);

    await service.changeDriverPassword('driver-uid', 'new-pass-123');

    expect(httpsCallable).toHaveBeenCalledWith({}, 'manageUserAccount');
    expect((httpsCallable as jest.Mock).mock.results[0].value).toHaveBeenCalledWith({
      action: 'changeDriverPassword',
      userId: 'driver-uid',
      newPassword: 'new-pass-123',
    });
    expect(mockNotificationService.logChange).toHaveBeenCalledWith(
      'EDIT',
      'Se actualizó la contraseña de un conductor'
    );
  });
});

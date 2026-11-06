import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import UsersPageComponent from './users-page.component';
import { GtuUsersService } from '../../services/gtu-users.service';

describe('UsersPageComponent', () => {
  const serviceMock = {
    createUser: jest.fn(),
    deleteUser: jest.fn(),
    users: signal([]),
  };
  beforeEach(() => {
    jest.clearAllMocks();
    serviceMock.createUser.mockResolvedValue(undefined);
    serviceMock.deleteUser.mockResolvedValue(undefined);

    TestBed.configureTestingModule({
      providers: [{ provide: GtuUsersService, useValue: serviceMock }],
    });
  });

  it('should include email field when role is ADMIN', () => {
    const component = TestBed.runInInjectionContext(() => new UsersPageComponent());

    component.roleValue.set('ADMIN');

    expect(component.usersForm().some((field) => field.id === 'email')).toBe(true);
  });

  it('should exclude email field when role is DRIVER', () => {
    const component = TestBed.runInInjectionContext(() => new UsersPageComponent());

    component.roleValue.set('DRIVER');

    expect(component.usersForm().some((field) => field.id === 'email')).toBe(false);
  });

  it('should create user and reset form values', async () => {
    const component = TestBed.runInInjectionContext(() => new UsersPageComponent());
    serviceMock.createUser.mockResolvedValue(undefined);

    component.nameValue.set('Ana');
    component.lastnameValue.set('Lopez');
    component.emailValue.set('ana@gtu.com');
    component.passwordValue.set('123456');
    component.roleValue.set('ADMIN');

    await component.createUser({ name: 'Ana', lastname: 'Lopez', role: 'ADMIN', password: '123456', email: 'ana@gtu.com' });

    expect(serviceMock.createUser).toHaveBeenCalledWith({ name: 'Ana', lastname: 'Lopez', role: 'ADMIN', password: '123456', email: 'ana@gtu.com' });
    expect(component.nameValue()).toBe('');
    expect(component.lastnameValue()).toBe('');
    expect(component.emailValue()).toBe('');
    expect(component.passwordValue()).toBe('');
    expect(component.roleValue()).toBe('DRIVER');
  });

  it('should keep form values when createUser fails', async () => {
    const component = TestBed.runInInjectionContext(() => new UsersPageComponent());
    serviceMock.createUser.mockRejectedValue(new Error('firebase unavailable'));

    component.nameValue.set('Carlos');
    component.lastnameValue.set('Rios');
    component.passwordValue.set('123456');
    component.roleValue.set('DRIVER');

    await component.createUser({
      name: 'Carlos',
      lastname: 'Rios',
      role: 'DRIVER',
      password: '123456',
    });

    expect(component.nameValue()).toBe('Carlos');
    expect(component.lastnameValue()).toBe('Rios');
    expect(component.passwordValue()).toBe('123456');
    expect(component.roleValue()).toBe('DRIVER');
  });

});

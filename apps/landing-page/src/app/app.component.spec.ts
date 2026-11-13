import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { environment } from '../environments/environment';

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
    }).compileComponents();
  });

  const render = () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('muestra el año actual en el pie', () => {
    expect(render().querySelector('.footer')?.textContent).toContain(String(new Date().getFullYear()));
  });

  it('el botón principal lleva a la web de pasajeros', () => {
    const cta = render().querySelector<HTMLAnchorElement>('.hero .cta');
    expect(cta?.textContent).toContain('Ver rutas y buses');
    expect(cta?.getAttribute('href')).toBe(environment.urls.userWeb);
  });

  it('todos los accesos a pasajeros apuntan a la misma web', () => {
    const links = Array.from(render().querySelectorAll<HTMLAnchorElement>('a.cta, a.preview'));
    expect(links.length).toBe(3);
    links.forEach((link) => expect(link.getAttribute('href')).toBe(environment.urls.userWeb));
  });

  it('mantiene un acceso discreto para administradores', () => {
    const adminLinks = Array.from(render().querySelectorAll<HTMLAnchorElement>('a')).filter(
      (link) => link.getAttribute('href') === environment.urls.adminWeb,
    );
    expect(adminLinks.length).toBe(2);
  });

  it('explica el uso en tres pasos', () => {
    expect(render().querySelectorAll('.steps-list .step').length).toBe(3);
  });

  it('should have theme toggle button', () => {
    expect(render().querySelector('.theme-toggle')).toBeTruthy();
  });
});

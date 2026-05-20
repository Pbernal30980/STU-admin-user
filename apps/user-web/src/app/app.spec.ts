import { Firestore } from '@angular/fire/firestore';
import { TestBed } from '@angular/core/testing';
import { App } from './app';

jest.mock('@angular/fire/firestore', () => ({
  Firestore: class MockFirestore {},
  collection: jest.fn(() => ({})),
  onSnapshot: jest.fn((_reference, observer) => {
    observer({ docs: [] });
    return jest.fn();
  }),
}));

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [{ provide: Firestore, useValue: {} }],
    }).compileComponents();
  });

  it('should render the public route map shell', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.user-shell')).not.toBeNull();
    expect(compiled.querySelector('h1')?.textContent).toContain('Rutas en tiempo real');
  });
});

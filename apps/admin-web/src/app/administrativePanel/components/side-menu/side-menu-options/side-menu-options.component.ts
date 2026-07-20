import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import type { MenuOption } from '../../../interfaces/models.interface';

@Component({
  selector: 'app-side-menu-options',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './side-menu-options.component.html',
})
export class SideMenuOptionsComponent {
  menuOptions: MenuOption[] = [
    {
      icon: 'fa-solid fa-house',
      label: 'Inicio',
      route: '/dashboard/home',
      style: ''
    },
    {
      icon: 'fa-solid fa-bus',
      label: 'Rutas',
      route: '/dashboard/routes',
      style: ''
    },
    {
      icon: 'fa-solid fa-hand',
      label: 'Paradas',
      route: '/dashboard/stops',
      style: ''
    },
    {
      icon: 'fa-solid fa-map-marker-alt',
      label: 'Barrios',
      route: '/dashboard/neighborhoods',
      style: ''
    },
    {
      icon: 'fa-solid fa-users',
      label: 'Usuarios',
      route: '/dashboard/users',
      style: ''
    },
    {
      icon: 'fa-solid fa-bus-simple',
      label: 'Buses',
      route: '/dashboard/buses',
      style: ''
    },
    {
      icon: 'fa-solid fa-route',
      label: 'Asignar Conductor',
      route: '/dashboard/assign-driver',
      style: ''
    },
  ];
}

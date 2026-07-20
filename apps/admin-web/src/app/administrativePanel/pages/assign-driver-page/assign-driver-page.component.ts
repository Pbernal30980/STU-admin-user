import { Component, inject } from '@angular/core';
import { HeaderComponent } from "../../components/header/header.component";
import { SelectedItemRouteOrDriverComponent } from "./selected-item-route-or-driver/selected-item-route-or-driver.component";
import { GtuRoutesService } from '../../services/gtu-routes.service';
import { GtuUsersService } from '../../services/gtu-users.service';
import { GtuAssignDriverService } from '../../services/gtu-assign-driver.service';
import { GtuBusesService } from '../../services/gtu-buses.service';

@Component({
  selector: 'app-assign-driver',
  imports: [HeaderComponent, SelectedItemRouteOrDriverComponent],
  templateUrl: './assign-driver-page.component.html',
})
export default class AssignDriverPageComponent {

  serviceRoute = inject(GtuRoutesService);
  serviceUser = inject(GtuUsersService);
  serviceAssignDriver = inject(GtuAssignDriverService);
  serviceBus = inject(GtuBusesService);

  async createDriverAssignmet() {
    const routeId = this.serviceRoute.routeSelected()?.id;
    const driverId = this.serviceUser.userSelected()?.id;
    const busId = this.serviceBus.busSelected()?.id;

    if (!routeId || !driverId || !busId) {
      console.warn('[AssignDriverPageComponent] Debe seleccionar una ruta, un conductor y un bus');
      return;
    }

    const created = await this.serviceAssignDriver.createDriverAssignment(routeId, driverId, busId);

    if (!created) {
      return;
    }

    this.serviceRoute.clearRouteSelected();
    this.serviceUser.clearUserSelected();
    this.serviceBus.clearBusSelected();
  }
  getRouteNameById(routeId: string): string | undefined {
    const route = this.serviceRoute.routes()?.find((route) => route.id === routeId);
    return route ? route.name : undefined;
  }

  getUserNameById(userId: string): string | undefined {
    const user = this.serviceUser.userDriver()?.find((user) => user.id === userId);
    return user ? user.name : undefined;
  }

  getBusNameById(busId: string): string | undefined {
    const bus = this.serviceBus.buses()?.find((bus) => bus.id === busId);
    return bus ? bus.plate : undefined;
  }

  async deleteAssignment(assignmentId: string) {
    await this.serviceAssignDriver.deleteDriverAssignment(assignmentId);
  }
}

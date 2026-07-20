import {AssignDriver, Neighborhood, Routes, Stops, User } from "../interfaces/models.interface"
import { DataAssignDriver, DataNeighborhood, DataRoutes, DataStops, DataUsers} from "../interfaces/reponses.interface"

export class GtuMapper{
  static mapDataNeighborhoodToNeighborhood(item:  DataNeighborhood): Neighborhood{
    return {
        id: item.id.toString(),
        name: item.name,
      }
  }
  static mapDataNeighborhoodToNeighborhoodArray(items : DataNeighborhood[]): Neighborhood[] {
    return items.map(this.mapDataNeighborhoodToNeighborhood)
  }
  static mapDataStopsToStops(item: DataStops): Stops{
    return {
        id: item.id.toString(),
        name: item.name,
        description: item.description,
        neighborhoodId: item.neighborhoodId.toString(),
        latitude: item.latitude,
        longitude: item.longitude,
    }
  }

  static mapDataStopsToStopsArray(items : DataStops[]): Stops[] {
    return items.map(this.mapDataStopsToStops)
  }


  static mapDataUsersToUser(item:  DataUsers): User{
    return {
        id: item.id.toString(),
        name: item.name,
        email: item.email,
        password: item.password,
        role: item.role,
        status: item.status,
      }
  }
  static mapDataUsersToUserArray(items : DataUsers[]): User[] {
    return items.map(this.mapDataUsersToUser)
  }

  static mapDataAssignDriverToAssignDriver(item:  DataAssignDriver): AssignDriver{
    return {
        id: item.id.toString(),
        driverId: item.driverId.toString(),
        routeId: item.routeId.toString(),
        busId: item.busId?.toString() || '',
        isActive: true,
      }
  }
  static mapDataAssignDriverToAssignDriverArray(items : DataAssignDriver[]): AssignDriver[] {
    return items.map(this.mapDataAssignDriverToAssignDriver)
  }

  static mapDataRoutesToRoutes(item: DataRoutes): Routes{
    const neighborhoodIds = item.neighborhoodIds.map(id => id.toString());
    const stopIdsOrdered = item.stops.map(id => id.toString());

    return {
        id: item.id.toString(),
        name: item.name,
        description: item.description,
        startTime: item.startTime,
        endTime: item.endTime,
        neighborhoodIds,
        stopIdsOrdered,
        pathCoordinates: [],
        pathMeta: null,
        status: 'draft',
        isActive: true,
        neighborhoods: neighborhoodIds,
        stops: stopIdsOrdered,
    }
  }
  static mapDataRoutesToRoutesArray(items : DataRoutes[]): Routes[] {
    return items.map(this.mapDataRoutesToRoutes)
  }
}

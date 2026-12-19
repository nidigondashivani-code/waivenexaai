import { pathParam, validatedQuery, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { CreateLocationDto, ListLocationsQueryDto, UpdateLocationDto } from '#app/dto/locations/location.dto.js';
import { LocationsService } from '#app/services/locations/locations.service.js';

export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  /** List locations (primary first; search, sort, paginate) */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ListLocationsQueryDto>(req);
    return reply(res, 200, await this.locations.list(organizationId, query));
  };

  /** Add a location (the first one becomes primary) */
  create = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CreateLocationDto>(req);
    return reply(res, 201, await this.locations.create(organizationId, dto));
  };

  /** One location */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'locationId');
    return reply(res, 200, await this.locations.get(organizationId, id));
  };

  /** Update a location (isPrimary: true moves the primary flag here) */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'locationId');
    const dto = validatedBody<UpdateLocationDto>(req);
    return reply(res, 200, await this.locations.update(organizationId, id, dto));
  };

  /** Delete a location (the oldest remaining one becomes primary if needed) */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'locationId');
    return reply(res, 200, await this.locations.remove(organizationId, id));
  };
}

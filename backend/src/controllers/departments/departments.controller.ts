import { pathParam, validatedQuery, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { DepartmentsService } from '#app/services/departments/departments.service.js';
import { CreateDepartmentDto, ListDepartmentsQueryDto, SetDepartmentMembersDto, UpdateDepartmentDto } from '#app/dto/departments/department.dto.js';

export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  /** List departments (search, sort, paginate) */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ListDepartmentsQueryDto>(req);
    return reply(res, 200, await this.departments.list(organizationId, query));
  };

  /** Create a department */
  create = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CreateDepartmentDto>(req);
    return reply(res, 201, await this.departments.create(organizationId, dto));
  };

  /** Department with its members */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'departmentId');
    return reply(res, 200, await this.departments.get(organizationId, id));
  };

  /** Update name, description, head (and optionally the member list) */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'departmentId');
    const dto = validatedBody<UpdateDepartmentDto>(req);
    return reply(res, 200, await this.departments.update(organizationId, id, dto));
  };

  /** Replace the member list (the head always stays a member) */
  setMembers = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'departmentId');
    const dto = validatedBody<SetDepartmentMembersDto>(req);
    return reply(res, 200, await this.departments.setMembers(organizationId, id, dto.userIds));
  };

  /** Delete a department (members and teams are kept, just unassigned) */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'departmentId');
    return reply(res, 200, await this.departments.remove(organizationId, id));
  };
}

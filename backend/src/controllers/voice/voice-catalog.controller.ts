import { pathParam, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { CatalogListQueryDto } from '#app/dto/voice/list.dto.js';
import { VoiceCatalogService } from '#app/services/voice/voice-catalog.service.js';

export class VoiceCatalogController {
  constructor(private readonly service: VoiceCatalogService) {}

  sources = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const q = validatedQuery<CatalogListQueryDto>(req);
    return reply(res, 200, await this.service.list(org, q, 'knowledge'));
  };

  createSource = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const body: unknown = req.body;
    return reply(res, 201, await this.service.saveSource(org, body));
  };

  updateSource = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    const body: unknown = req.body;
    return reply(res, 200, await this.service.updateSource(org, id, body));
  };

  link = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    const body: unknown = req.body;
    return reply(res, 200, await this.service.saveSource(org, body, id));
  };

  sync = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 201, await this.service.sync(org, id));
  };

  test = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    const body: unknown = req.body;
    return reply(res, 201, await this.service.test(org, id, body));
  };

  deleteSource = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.service.remove(org, id, 'knowledge'));
  };

  workflows = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const q = validatedQuery<CatalogListQueryDto>(req);
    return reply(res, 200, await this.service.list(org, q, 'workflows'));
  };

  createWorkflow = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const body: unknown = req.body;
    return reply(res, 201, await this.service.saveWorkflow(org, body));
  };

  edit = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    const body: unknown = req.body;
    return reply(res, 200, await this.service.saveWorkflow(org, body, id));
  };

  duplicate = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 201, await this.service.duplicate(org, id));
  };

  deleteWorkflow = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.service.remove(org, id, 'workflows'));
  };
}

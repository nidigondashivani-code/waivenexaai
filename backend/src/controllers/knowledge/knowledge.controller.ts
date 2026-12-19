import { queryValue, pathParam } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import type { UploadedKnowledgeFile } from '#app/interfaces/knowledge/knowledge.interfaces.js';
import { KnowledgeIngestionService } from '#app/services/knowledge/knowledge-ingestion.service.js';
import { KnowledgeService } from '#app/services/knowledge/knowledge.service.js';
import { choice, id, integer, object } from '#app/validators/knowledge/knowledge.validators.js';

export class KnowledgeController {
  constructor(
    private readonly knowledge: KnowledgeService,
    private readonly ingestion: KnowledgeIngestionService,
  ) {}

  listBases = async (req: Request, res: Response): Promise<void> => {
    const after = queryValue(req, 'after');
    return reply(res, 200, await this.knowledge.list(req.membership!, 'bases', after));
  };

  createBase = async (req: Request, res: Response): Promise<void> => {
    const body: unknown = req.body;
    return reply(res, 201, await this.knowledge.saveBase(req.membership!, object(body)));
  };

  updateBase = async (req: Request, res: Response): Promise<void> => {
    const key = pathParam(req, 'id');
    const body: unknown = req.body;
    return reply(res, 200, await this.knowledge.saveBase(req.membership!, object(body), id(key)));
  };

  deleteBase = async (req: Request, res: Response): Promise<void> => {
    const key = pathParam(req, 'id');
    return reply(res, 200, await this.knowledge.remove(req.membership!, 'bases', id(key)));
  };

  listCollections = async (req: Request, res: Response): Promise<void> => {
    const after = queryValue(req, 'after');
    return reply(res, 200, await this.knowledge.list(req.membership!, 'collections', after));
  };

  createCollection = async (req: Request, res: Response): Promise<void> => {
    const body: unknown = req.body;
    return reply(res, 201, await this.knowledge.saveCollection(req.membership!, object(body)));
  };

  updateCollection = async (req: Request, res: Response): Promise<void> => {
    const key = pathParam(req, 'id');
    const body: unknown = req.body;
    return reply(res, 200, await this.knowledge.saveCollection(req.membership!, object(body), id(key)));
  };

  deleteCollection = async (req: Request, res: Response): Promise<void> => {
    const key = pathParam(req, 'id');
    return reply(res, 200, await this.knowledge.remove(req.membership!, 'collections', id(key)));
  };

  listDocuments = async (req: Request, res: Response): Promise<void> => {
    const after = queryValue(req, 'after');
    const kind = queryValue(req, 'kind');
    return reply(res, 200, await this.knowledge.list(req.membership!, 'documents', after, kind));
  };

  document = async (req: Request, res: Response): Promise<void> => {
    const key = pathParam(req, 'id');
    const revision = queryValue(req, 'revision');
    const after = queryValue(req, 'afterChunk');
    return reply(res, 200, await this.knowledge.documentDetails(req.membership!, id(key), revision === undefined ? undefined : integer(Number(revision), 1, 1e9, 1),
      after === undefined ? undefined : integer(Number(after), 0, 1e9, 0)));
  };

  createDocument = async (req: Request, res: Response): Promise<void> => {
    const body: unknown = req.body;
    return reply(res, 201, await this.knowledge.saveDocument(req.membership!, object(body)));
  };

  updateDocument = async (req: Request, res: Response): Promise<void> => {
    const key = pathParam(req, 'id');
    const body: unknown = req.body;
    return reply(res, 200, await this.knowledge.saveDocument(req.membership!, object(body), id(key)));
  };

  deleteDocument = async (req: Request, res: Response): Promise<void> => {
    const key = pathParam(req, 'id');
    return reply(res, 200, await this.knowledge.remove(req.membership!, 'documents', id(key)));
  };

  audit = async (req: Request, res: Response): Promise<void> => {
    const key = pathParam(req, 'id');
    return reply(res, 200, await this.knowledge.auditHistory(req.membership!, id(key)));
  };

  revision = async (req: Request, res: Response): Promise<void> => {
    const key = pathParam(req, 'id');
    const version = pathParam(req, 'revision');
    const action = pathParam(req, 'action');
    return reply(res, 201, await this.knowledge.revisionAction(req.membership!, id(key), integer(Number(version), 1, 1e9, 1), choice(action, ['rollback', 'retry'], 'retry')));
  };

  upload = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as Record<string, string>;
    const file = req.file as UploadedKnowledgeFile | undefined;
    return reply(res, 201, await this.ingestion.upload(req.membership!, body, file));
  };

  crawl = async (req: Request, res: Response): Promise<void> => {
    const body: unknown = req.body;
    return reply(res, 201, await this.ingestion.crawl(req.membership!, body));
  };

  search = async (req: Request, res: Response): Promise<void> => {
    const body: unknown = req.body;
    return reply(res, 201, await this.knowledge.search(req.membership!, object(body)));
  };

  retrieve = async (req: Request, res: Response): Promise<void> => {
    const body: unknown = req.body;
    return reply(res, 201, await this.knowledge.search(req.membership!, object(body), true));
  };

  settings = async (req: Request, res: Response): Promise<void> => {
    return reply(res, 200, await this.knowledge.settings(req.membership!));
  };

  updateSettings = async (req: Request, res: Response): Promise<void> => {
    const body: unknown = req.body;
    return reply(res, 200, await this.knowledge.updateSettings(req.membership!, object(body)));
  };

  dashboard = async (req: Request, res: Response): Promise<void> => {
    return reply(res, 200, await this.knowledge.dashboard(req.membership!));
  };

  analytics = async (req: Request, res: Response): Promise<void> => {
    return reply(res, 200, await this.knowledge.analytics(req.membership!));
  };

  models = async (_req: Request, res: Response): Promise<void> => {
    return reply(res, 200, this.knowledge.models());
  };
}

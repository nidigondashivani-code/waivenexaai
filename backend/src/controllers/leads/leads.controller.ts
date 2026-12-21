import type { Request, Response } from 'express';
import { currentActor, pathParam, validatedBody, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { LeadsService } from '#app/services/leads/leads.service.js';
import type {
  AssignLeadDto, CloseLeadDto, CreateLeadDto, CreateTaskDto, LeadNoteDto, LeadTimelineQueryDto, ListLeadsQueryDto, ListTasksQueryDto, UpdateLeadDto, UpdateTaskDto,
} from '#app/dto/leads/lead.dto.js';

const org = (req: Request) => pathParam(req, 'organizationId');

export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  /** List leads (search, filter by status, priority and assignee, sort, paginate) */
  list = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.leads.list(org(req), currentActor(req), validatedQuery<ListLeadsQueryDto>(req)));

  /** Create a lead */
  create = async (req: Request, res: Response): Promise<void> => reply(res, 201, await this.leads.create(org(req), currentActor(req), validatedBody<CreateLeadDto>(req)));

  /** One lead */
  get = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.leads.get(org(req), currentActor(req), pathParam(req, 'leadId')));

  /** Change lead details, priority or open status */
  update = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.leads.update(org(req), currentActor(req), pathParam(req, 'leadId'), validatedBody<UpdateLeadDto>(req)));

  /** Assign the lead to an employee (or unassign) */
  assign = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.leads.assign(org(req), currentActor(req), pathParam(req, 'leadId'), validatedBody<AssignLeadDto>(req)));

  /** Close the lead as won or lost */
  close = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.leads.close(org(req), currentActor(req), pathParam(req, 'leadId'), validatedBody<CloseLeadDto>(req)));

  /** Add a note to the lead's history */
  addNote = async (req: Request, res: Response): Promise<void> =>
    reply(res, 201, await this.leads.addNote(org(req), currentActor(req), pathParam(req, 'leadId'), validatedBody<LeadNoteDto>(req).note));

  /** The lead's history: creation, changes, assignments, notes and closing */
  timeline = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.leads.timeline(org(req), currentActor(req), pathParam(req, 'leadId'), validatedQuery<LeadTimelineQueryDto>(req)));

  /** Delete a lead with its history */
  remove = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.leads.remove(org(req), currentActor(req), pathParam(req, 'leadId')));

  /** List tasks (filter by status, lead and assignee) */
  listTasks = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.leads.listTasks(org(req), currentActor(req), validatedQuery<ListTasksQueryDto>(req)));

  /** Create a task, optionally for a lead and an employee */
  createTask = async (req: Request, res: Response): Promise<void> => reply(res, 201, await this.leads.createTask(org(req), currentActor(req), validatedBody<CreateTaskDto>(req)));

  /** One task */
  getTask = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.leads.getTask(org(req), currentActor(req), pathParam(req, 'taskId')));

  /** Change a task (employees: the status of their own tasks) */
  updateTask = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.leads.updateTask(org(req), currentActor(req), pathParam(req, 'taskId'), validatedBody<UpdateTaskDto>(req)));

  /** Mark a task as done */
  completeTask = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.leads.completeTask(org(req), currentActor(req), pathParam(req, 'taskId')));

  /** Delete a task */
  removeTask = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.leads.removeTask(org(req), currentActor(req), pathParam(req, 'taskId')));
}

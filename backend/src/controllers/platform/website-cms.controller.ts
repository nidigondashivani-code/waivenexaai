import type { Request, Response } from 'express';
import { currentUser, pathParam, validatedBody, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { WebsiteCmsService } from '#app/services/platform/website-cms.service.js';
import type { BlogPostDto, FaqDto, TestimonialDto, WebsiteContentDto, WebsiteMediaDto, WebsiteMediaQueryDto, WebsiteSectionDto, WebsiteSeoDto, WebsiteSettingsDto } from '#app/dto/platform/website.dto.js';

export class WebsiteCmsController {
  constructor(private readonly cms: WebsiteCmsService) {}

  public = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.publicContent());
  content = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.content());
  sections = async (_req: Request, res: Response): Promise<void> => reply(res, 200, { sections: await this.cms.sections() });
  createSection = async (req: Request, res: Response): Promise<void> => reply(res, 201, await this.cms.createSection(validatedBody<WebsiteSectionDto>(req), currentUser(req).id));
  updateSection = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.updateSection(pathParam(req, 'id'), validatedBody<WebsiteSectionDto>(req), currentUser(req).id));
  publishSection = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.publishSection(pathParam(req, 'id'), currentUser(req).id));
  deleteSection = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.deleteSection(pathParam(req, 'id'), currentUser(req).id));
  createContent = async (req: Request, res: Response): Promise<void> => reply(res, 201, await this.cms.createContent(validatedBody<WebsiteContentDto>(req), currentUser(req).id));
  updateContent = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.updateContent(pathParam(req, 'id'), validatedBody<WebsiteContentDto>(req), currentUser(req).id));
  publishContent = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.publishContent(pathParam(req, 'id'), currentUser(req).id));
  uploadMedia = async (req: Request, res: Response): Promise<void> => reply(res, 201, await this.cms.media(validatedBody<WebsiteMediaDto>(req), currentUser(req).id));
  media = async (req: Request, res: Response): Promise<void> => { const q = validatedQuery<WebsiteMediaQueryDto>(req); const [items, total] = await this.cms.listMedia(q.page, q.pageSize); return reply(res, 200, { items, total, page: q.page, pageSize: q.pageSize }); };
  seo = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.seo());
  updateSeo = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.updateSeo(validatedBody<WebsiteSeoDto>(req), currentUser(req).id));
  settings = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.settings());
  updateSettings = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.updateSettings(validatedBody<WebsiteSettingsDto>(req), currentUser(req).id));
  testimonials = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.testimonials());
  createTestimonial = async (req: Request, res: Response): Promise<void> => reply(res, 201, await this.cms.createTestimonial(validatedBody<TestimonialDto>(req)));
  updateTestimonial = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.updateTestimonial(pathParam(req, 'id'), validatedBody<TestimonialDto>(req)));
  deleteTestimonial = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.deleteTestimonial(pathParam(req, 'id')));
  faqs = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.faqs());
  createFaq = async (req: Request, res: Response): Promise<void> => reply(res, 201, await this.cms.createFaq(validatedBody<FaqDto>(req)));
  updateFaq = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.updateFaq(pathParam(req, 'id'), validatedBody<FaqDto>(req)));
  deleteFaq = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.deleteFaq(pathParam(req, 'id')));
  blogPosts = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.blogPosts());
  createBlogPost = async (req: Request, res: Response): Promise<void> => reply(res, 201, await this.cms.createBlogPost(validatedBody<BlogPostDto>(req)));
  updateBlogPost = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.updateBlogPost(pathParam(req, 'id'), validatedBody<BlogPostDto>(req)));
  deleteBlogPost = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.cms.deleteBlogPost(pathParam(req, 'id')));
}

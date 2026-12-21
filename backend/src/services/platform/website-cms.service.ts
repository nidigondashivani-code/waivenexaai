import { NotFoundException } from '#app/utils/http-exceptions.js';
import type { AuditService } from '#app/services/audit/audit.service.js';
import type { WebsiteRepository } from '#app/repositories/platform/website.repository.js';
import type { BlogPostDto, FaqDto, TestimonialDto, WebsiteContentDto, WebsiteMediaDto, WebsiteSectionDto, WebsiteSeoDto, WebsiteSettingsDto } from '#app/dto/platform/website.dto.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';

export class WebsiteCmsService {
  constructor(private readonly repo: WebsiteRepository, private readonly audit: AuditService) {}

  async publicContent() {
    const [sections, seo, settings, plans, testimonials, faqs, blogPosts] = await Promise.all([this.repo.sections(false), this.repo.seo(), this.repo.settings(), this.repo.plans(), this.repo.testimonials(), this.repo.faqs(), this.repo.blogPosts()]);
    return { sections, seo, settings, plans, testimonials, faqs, blogPosts };
  }

  async content() {
    const [sections, seo, settings, plans] = await Promise.all([this.repo.sections(true), this.repo.seo(), this.repo.settings(), this.repo.plans()]);
    return { sections, seo, settings, plans };
  }

  sections() { return this.repo.sections(true); }

  async createSection(dto: WebsiteSectionDto, actorId: string) {
    const section = await this.repo.createSection({ sectionName: dto.sectionName, draftContent: (dto.draftContent ?? {}) as Prisma.InputJsonValue, displayOrder: dto.displayOrder ?? 0, isVisible: dto.isVisible ?? true, updatedById: actorId });
    await this.audit.created('website-cms', 'WebsiteSection', section, null);
    return section;
  }

  async updateSection(id: string, dto: WebsiteSectionDto, actorId: string) {
    const before = await this.repo.section(id);
    if (!before) throw new NotFoundException({ message: 'Website section not found', code: 'WEBSITE_SECTION_NOT_FOUND' });
    const section = await this.repo.updateSection(id, { ...(dto.sectionName !== undefined ? { sectionName: dto.sectionName } : {}), ...(dto.draftContent !== undefined ? { draftContent: dto.draftContent as Prisma.InputJsonValue, draftVersion: { increment: 1 } } : {}), ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}), ...(dto.isVisible !== undefined ? { isVisible: dto.isVisible } : {}), updatedById: actorId, status: 'DRAFT' });
    await this.audit.updated('website-cms', 'WebsiteSection', before, section, null);
    return section;
  }

  async publishSection(id: string, actorId: string) {
    void actorId;
    const before = await this.repo.section(id);
    if (!before) throw new NotFoundException({ message: 'Website section not found', code: 'WEBSITE_SECTION_NOT_FOUND' });
    const section = await this.repo.updateSection(id, { publishedContent: before.draftContent as Prisma.InputJsonValue, publishedVersion: before.draftVersion, status: 'PUBLISHED', publishedAt: new Date() });
    await this.audit.updated('website-cms', 'WebsiteSection', before, section, null);
    return section;
  }

  async deleteSection(id: string, actorId: string) {
    void actorId;
    const section = await this.repo.section(id);
    if (!section) throw new NotFoundException({ message: 'Website section not found', code: 'WEBSITE_SECTION_NOT_FOUND' });
    await this.repo.deleteSection(id);
    await this.audit.deleted('website-cms', 'WebsiteSection', section, null);
    return { id, deleted: true };
  }

  async createContent(dto: WebsiteContentDto, actorId: string) {
    void actorId;
    if (!dto.sectionId) throw new NotFoundException({ message: 'sectionId is required', code: 'WEBSITE_SECTION_REQUIRED' });
    if (!(await this.repo.section(dto.sectionId))) throw new NotFoundException({ message: 'Website section not found', code: 'WEBSITE_SECTION_NOT_FOUND' });
    const content = await this.repo.createContent({ sectionId: dto.sectionId, title: dto.title, description: dto.description, imageUrl: dto.imageUrl, buttonText: dto.buttonText, buttonLink: dto.buttonLink, metadata: (dto.metadata ?? {}) as Prisma.InputJsonValue, displayOrder: dto.displayOrder ?? 0 });
    await this.audit.created('website-cms', 'WebsiteContent', content, null);
    return content;
  }

  async updateContent(id: string, dto: WebsiteContentDto, actorId: string) {
    void actorId;
    const before = await this.repo.content(id);
    if (!before) throw new NotFoundException({ message: 'Website content not found', code: 'WEBSITE_CONTENT_NOT_FOUND' });
    const content = await this.repo.updateContent(id, { title: dto.title, description: dto.description, imageUrl: dto.imageUrl, buttonText: dto.buttonText, buttonLink: dto.buttonLink, metadata: dto.metadata as Prisma.InputJsonValue | undefined, displayOrder: dto.displayOrder, status: 'DRAFT' });
    await this.audit.updated('website-cms', 'WebsiteContent', before, content, null);
    return content;
  }

  async publishContent(id: string, actorId: string) {
    void actorId;
    const before = await this.repo.content(id);
    if (!before) throw new NotFoundException({ message: 'Website content not found', code: 'WEBSITE_CONTENT_NOT_FOUND' });
    const content = await this.repo.updateContent(id, { status: 'PUBLISHED' });
    await this.audit.updated('website-cms', 'WebsiteContent', before, content, null);
    return content;
  }

  async media(dto: WebsiteMediaDto, actorId: string) {
    const media = await this.repo.createMedia({ ...dto, uploadedById: actorId });
    await this.audit.created('website-cms', 'Media', media, null);
    return media;
  }

  listMedia(page: number, pageSize: number) { return this.repo.media(page, pageSize); }
  updateSeo(dto: WebsiteSeoDto, actorId: string) { return this.repo.upsertSeo({ ...dto, keywords: dto.keywords ?? [], updatedById: actorId }); }
  updateSettings(dto: WebsiteSettingsDto, actorId: string) { return this.repo.upsertSettings({ ...dto, socialLinks: (dto.socialLinks ?? {}) as Prisma.InputJsonValue, updatedById: actorId }); }
  seo() { return this.repo.seo(); }
  settings() { return this.repo.settings(); }

  testimonials() { return this.repo.adminTestimonials(); }
  async createTestimonial(dto: TestimonialDto) { return this.repo.createTestimonial({ ...dto, status: (dto.status as 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' | undefined) ?? 'DRAFT' }); }
  async updateTestimonial(id: string, dto: TestimonialDto) { return this.repo.updateTestimonial(id, { ...dto, ...(dto.status ? { status: dto.status as 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' } : {}) } as Prisma.TestimonialUncheckedUpdateInput); }
  deleteTestimonial(id: string) { return this.repo.deleteTestimonial(id); }
  faqs() { return this.repo.adminFaqs(); }
  async createFaq(dto: FaqDto) { return this.repo.createFaq({ ...dto, status: (dto.status as 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' | undefined) ?? 'DRAFT' }); }
  updateFaq(id: string, dto: FaqDto) { return this.repo.updateFaq(id, { ...dto, ...(dto.status ? { status: dto.status as 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' } : {}) } as Prisma.FaqUncheckedUpdateInput); }
  deleteFaq(id: string) { return this.repo.deleteFaq(id); }
  blogPosts() { return this.repo.adminBlogPosts(); }
  async createBlogPost(dto: BlogPostDto) { return this.repo.createBlogPost({ ...dto, status: (dto.status as 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' | undefined) ?? 'DRAFT' }); }
  updateBlogPost(id: string, dto: BlogPostDto) { return this.repo.updateBlogPost(id, { ...dto, ...(dto.status ? { status: dto.status as 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' } : {}) } as Prisma.BlogPostUncheckedUpdateInput); }
  deleteBlogPost(id: string) { return this.repo.deleteBlogPost(id); }
}

import { PrismaService } from '#app/prisma/prisma.service.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';

export class WebsiteRepository {
  constructor(private readonly prisma: PrismaService) {}

  sections(includeDraft = true) {
    return this.prisma.websiteSection.findMany({
      where: includeDraft ? {} : { isVisible: true, status: 'PUBLISHED' },
      include: { contents: { where: includeDraft ? {} : { status: 'PUBLISHED' }, orderBy: { displayOrder: 'asc' } } },
      orderBy: { displayOrder: 'asc' },
    });
  }

  section(id: string) {
    return this.prisma.websiteSection.findUnique({ where: { id }, include: { contents: { orderBy: { displayOrder: 'asc' } } } });
  }

  createSection(data: Prisma.WebsiteSectionUncheckedCreateInput) { return this.prisma.websiteSection.create({ data }); }
  updateSection(id: string, data: Prisma.WebsiteSectionUncheckedUpdateInput) { return this.prisma.websiteSection.update({ where: { id }, data }); }
  deleteSection(id: string) { return this.prisma.websiteSection.delete({ where: { id } }); }
  content(id: string) { return this.prisma.websiteContent.findUnique({ where: { id } }); }
  updateContent(id: string, data: Prisma.WebsiteContentUncheckedUpdateInput) { return this.prisma.websiteContent.update({ where: { id }, data }); }
  createContent(data: Prisma.WebsiteContentUncheckedCreateInput) { return this.prisma.websiteContent.create({ data }); }
  deleteContent(id: string) { return this.prisma.websiteContent.delete({ where: { id } }); }
  media(page: number, pageSize: number) {
    const skip = (page - 1) * pageSize;
    return Promise.all([
      this.prisma.media.findMany({ orderBy: { createdAt: 'desc' }, skip, take: pageSize }),
      this.prisma.media.count(),
    ]);
  }
  createMedia(data: Prisma.MediaUncheckedCreateInput) { return this.prisma.media.create({ data }); }
  seo() { return this.prisma.sEOSettings.findUnique({ where: { id: 'default' } }); }
  upsertSeo(data: Prisma.SEOSettingsUncheckedCreateInput) { return this.prisma.sEOSettings.upsert({ where: { id: 'default' }, create: { ...data, id: 'default' }, update: data }); }
  settings() { return this.prisma.websiteSettings.findUnique({ where: { id: 'default' } }); }
  upsertSettings(data: Prisma.WebsiteSettingsUncheckedCreateInput) { return this.prisma.websiteSettings.upsert({ where: { id: 'default' }, create: { ...data, id: 'default' }, update: data }); }
  plans() { return this.prisma.subscriptionPlan.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }); }
  testimonials() { return this.prisma.testimonial.findMany({ where: { status: 'PUBLISHED' }, orderBy: { displayOrder: 'asc' } }); }
  faqs() { return this.prisma.faq.findMany({ where: { status: 'PUBLISHED' }, orderBy: { displayOrder: 'asc' } }); }
  blogPosts() { return this.prisma.blogPost.findMany({ where: { status: 'PUBLISHED' }, orderBy: { publishedAt: 'desc' } }); }
  adminTestimonials() { return this.prisma.testimonial.findMany({ orderBy: { displayOrder: 'asc' } }); }
  createTestimonial(data: Prisma.TestimonialUncheckedCreateInput) { return this.prisma.testimonial.create({ data }); }
  updateTestimonial(id: string, data: Prisma.TestimonialUncheckedUpdateInput) { return this.prisma.testimonial.update({ where: { id }, data }); }
  deleteTestimonial(id: string) { return this.prisma.testimonial.delete({ where: { id } }); }
  adminFaqs() { return this.prisma.faq.findMany({ orderBy: { displayOrder: 'asc' } }); }
  createFaq(data: Prisma.FaqUncheckedCreateInput) { return this.prisma.faq.create({ data }); }
  updateFaq(id: string, data: Prisma.FaqUncheckedUpdateInput) { return this.prisma.faq.update({ where: { id }, data }); }
  deleteFaq(id: string) { return this.prisma.faq.delete({ where: { id } }); }
  adminBlogPosts() { return this.prisma.blogPost.findMany({ orderBy: { updatedAt: 'desc' } }); }
  createBlogPost(data: Prisma.BlogPostUncheckedCreateInput) { return this.prisma.blogPost.create({ data }); }
  updateBlogPost(id: string, data: Prisma.BlogPostUncheckedUpdateInput) { return this.prisma.blogPost.update({ where: { id }, data }); }
  deleteBlogPost(id: string) { return this.prisma.blogPost.delete({ where: { id } }); }
}

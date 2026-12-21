import { type RequestHandler, Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { currentUser } from '#app/helpers/request.js';
import { validateBody, validateQuery } from '#app/middleware/validate.middleware.js';
import { BlogPostDto, FaqDto, TestimonialDto, WebsiteContentDto, WebsiteMediaDto, WebsiteMediaQueryDto, WebsiteSectionDto, WebsiteSeoDto, WebsiteSettingsDto } from '#app/dto/platform/website.dto.js';
import type { PlatformService } from '#app/services/platform/platform.service.js';
import type { WebsiteCmsController } from '#app/controllers/platform/website-cms.controller.js';

export function websiteCmsRoutes(c: WebsiteCmsController, platform: PlatformService, { rateLimit, authenticate }: RouteGuards): Router {
  const router = Router();
  const guard: RequestHandler[] = [authenticate, async (req, _res, next) => { await platform.assertAdmin(currentUser(req).id); next(); }];
  router.get('/content', rateLimit('website.content'), ...guard, c.content);
  router.put('/content/:id', rateLimit('website.content.update'), ...guard, validateBody(WebsiteContentDto), c.updateContent);
  router.get('/sections', rateLimit('website.sections'), ...guard, c.sections);
  router.post('/sections', rateLimit('website.sections.create'), ...guard, validateBody(WebsiteSectionDto), c.createSection);
  router.put('/sections/:id', rateLimit('website.sections.update'), ...guard, validateBody(WebsiteSectionDto), c.updateSection);
  router.post('/sections/:id/publish', rateLimit('website.sections.publish'), ...guard, c.publishSection);
  router.delete('/sections/:id', rateLimit('website.sections.delete'), ...guard, c.deleteSection);
  router.post('/content', rateLimit('website.content.create'), ...guard, validateBody(WebsiteContentDto), c.createContent);
  router.post('/content/:id/publish', rateLimit('website.content.publish'), ...guard, c.publishContent);
  router.post('/media/upload', rateLimit('website.media.upload'), ...guard, validateBody(WebsiteMediaDto), c.uploadMedia);
  router.get('/media', rateLimit('website.media'), ...guard, validateQuery(WebsiteMediaQueryDto), c.media);
  router.get('/seo', rateLimit('website.seo'), ...guard, c.seo);
  router.put('/seo', rateLimit('website.seo.update'), ...guard, validateBody(WebsiteSeoDto), c.updateSeo);
  router.get('/settings', rateLimit('website.settings'), ...guard, c.settings);
  router.put('/settings', rateLimit('website.settings.update'), ...guard, validateBody(WebsiteSettingsDto), c.updateSettings);
  router.get('/testimonials', ...guard, c.testimonials);
  router.post('/testimonials', ...guard, validateBody(TestimonialDto), c.createTestimonial);
  router.put('/testimonials/:id', ...guard, validateBody(TestimonialDto), c.updateTestimonial);
  router.delete('/testimonials/:id', ...guard, c.deleteTestimonial);
  router.get('/faqs', ...guard, c.faqs);
  router.post('/faqs', ...guard, validateBody(FaqDto), c.createFaq);
  router.put('/faqs/:id', ...guard, validateBody(FaqDto), c.updateFaq);
  router.delete('/faqs/:id', ...guard, c.deleteFaq);
  router.get('/blogs', ...guard, c.blogPosts);
  router.post('/blogs', ...guard, validateBody(BlogPostDto), c.createBlogPost);
  router.put('/blogs/:id', ...guard, validateBody(BlogPostDto), c.updateBlogPost);
  router.delete('/blogs/:id', ...guard, c.deleteBlogPost);
  return router;
}

export function publicWebsiteRoutes(c: WebsiteCmsController, { rateLimit }: RouteGuards): Router {
  const router = Router();
  router.get('/content', rateLimit('website.public.content'), c.public);
  return router;
}

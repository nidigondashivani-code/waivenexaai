CREATE TYPE "WebsitePublishStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

CREATE TABLE "website_sections" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "sectionName" TEXT NOT NULL,
  "draftContent" JSONB NOT NULL DEFAULT '{}',
  "publishedContent" JSONB NOT NULL DEFAULT '{}',
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "isVisible" BOOLEAN NOT NULL DEFAULT true,
  "status" "WebsitePublishStatus" NOT NULL DEFAULT 'DRAFT',
  "draftVersion" INTEGER NOT NULL DEFAULT 1,
  "publishedVersion" INTEGER NOT NULL DEFAULT 0,
  "publishedAt" TIMESTAMP(3),
  "updatedById" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "website_sections_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "website_sections_sectionName_key" ON "website_sections"("sectionName");
CREATE INDEX "website_sections_order_idx" ON "website_sections"("displayOrder", "isVisible", "status");

CREATE TABLE "website_content" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "sectionId" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "imageUrl" TEXT,
  "buttonText" TEXT,
  "buttonLink" TEXT,
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "status" "WebsitePublishStatus" NOT NULL DEFAULT 'DRAFT',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "website_content_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "website_content_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "website_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "website_content_section_idx" ON "website_content"("sectionId", "displayOrder", "status");

CREATE TABLE "media" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "fileName" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "fileType" TEXT NOT NULL,
  "storageKey" TEXT,
  "uploadedById" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "media_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "media_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "media_type_created_idx" ON "media"("fileType", "createdAt");
CREATE INDEX "media_uploadedBy_idx" ON "media"("uploadedById");

CREATE TABLE "seo_settings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "metaTitle" TEXT,
  "metaDescription" TEXT,
  "keywords" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "ogImage" TEXT,
  "twitterCardImage" TEXT,
  "googleAnalyticsId" TEXT,
  "searchConsoleVerification" TEXT,
  "updatedById" UUID,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "seo_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "website_settings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "brandName" TEXT,
  "logoUrl" TEXT,
  "faviconUrl" TEXT,
  "footerLogoUrl" TEXT,
  "primaryColor" TEXT,
  "secondaryColor" TEXT,
  "contactEmail" TEXT,
  "phoneNumber" TEXT,
  "socialLinks" JSONB NOT NULL DEFAULT '{}',
  "address" TEXT,
  "footerContent" TEXT,
  "copyrightText" TEXT,
  "updatedById" UUID,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "website_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "testimonials" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "customerName" TEXT NOT NULL,
  "companyName" TEXT,
  "profileImage" TEXT,
  "review" TEXT NOT NULL,
  "rating" INTEGER NOT NULL DEFAULT 5,
  "status" "WebsitePublishStatus" NOT NULL DEFAULT 'DRAFT',
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "testimonials_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "testimonials_status_order_idx" ON "testimonials"("status", "displayOrder");

CREATE TABLE "faqs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "question" TEXT NOT NULL,
  "answer" TEXT NOT NULL,
  "category" TEXT,
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "status" "WebsitePublishStatus" NOT NULL DEFAULT 'DRAFT',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "faqs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "faqs_status_order_idx" ON "faqs"("status", "displayOrder");

CREATE TABLE "blog_posts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "thumbnail" TEXT,
  "content" TEXT NOT NULL,
  "author" TEXT,
  "seoTitle" TEXT,
  "seoDescription" TEXT,
  "status" "WebsitePublishStatus" NOT NULL DEFAULT 'DRAFT',
  "publishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "blog_posts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "blog_posts_slug_key" ON "blog_posts"("slug");
CREATE INDEX "blog_posts_status_published_idx" ON "blog_posts"("status", "publishedAt");

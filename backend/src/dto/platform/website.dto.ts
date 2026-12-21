import { IsBoolean, IsInt, IsObject, IsOptional, IsString, IsUUID, MaxLength, Min, IsNumber } from 'class-validator';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';

export class WebsiteSectionDto {
  @IsString() @MaxLength(120) sectionName!: string;
  @IsOptional() @IsObject() draftContent?: Record<string, unknown>;
  @IsOptional() @IsInt() @Min(0) displayOrder?: number;
  @IsOptional() @IsBoolean() isVisible?: boolean;
}

export class WebsiteContentDto {
  @IsOptional() @IsUUID() sectionId?: string;
  @IsString() @MaxLength(240) title!: string;
  @IsOptional() @IsString() @MaxLength(20_000) description?: string;
  @IsOptional() @IsString() @MaxLength(2_000) imageUrl?: string;
  @IsOptional() @IsString() @MaxLength(160) buttonText?: string;
  @IsOptional() @IsString() @MaxLength(2_000) buttonLink?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
  @IsOptional() @IsInt() @Min(0) displayOrder?: number;
}

export class WebsiteMediaDto {
  @IsString() @MaxLength(255) fileName!: string;
  @IsString() @MaxLength(4_000) url!: string;
  @IsString() @MaxLength(120) fileType!: string;
  @IsOptional() @IsString() @MaxLength(1_000) storageKey?: string;
}

export class WebsiteSeoDto {
  @IsOptional() @IsString() @MaxLength(160) metaTitle?: string;
  @IsOptional() @IsString() @MaxLength(320) metaDescription?: string;
  @IsOptional() keywords?: string[];
  @IsOptional() @IsString() @MaxLength(4_000) ogImage?: string;
  @IsOptional() @IsString() @MaxLength(4_000) twitterCardImage?: string;
  @IsOptional() @IsString() @MaxLength(160) googleAnalyticsId?: string;
  @IsOptional() @IsString() @MaxLength(240) searchConsoleVerification?: string;
}

export class WebsiteSettingsDto {
  @IsOptional() @IsString() @MaxLength(160) brandName?: string;
  @IsOptional() @IsString() @MaxLength(4_000) logoUrl?: string;
  @IsOptional() @IsString() @MaxLength(4_000) faviconUrl?: string;
  @IsOptional() @IsString() @MaxLength(4_000) footerLogoUrl?: string;
  @IsOptional() @IsString() @MaxLength(20) primaryColor?: string;
  @IsOptional() @IsString() @MaxLength(20) secondaryColor?: string;
  @IsOptional() @IsString() @MaxLength(320) contactEmail?: string;
  @IsOptional() @IsString() @MaxLength(80) phoneNumber?: string;
  @IsOptional() @IsObject() socialLinks?: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(1_000) address?: string;
  @IsOptional() @IsString() @MaxLength(20_000) footerContent?: string;
  @IsOptional() @IsString() @MaxLength(240) copyrightText?: string;
}

export class WebsiteMediaQueryDto extends PaginationQueryDto {}

export class TestimonialDto {
  @IsString() @MaxLength(160) customerName!: string;
  @IsOptional() @IsString() @MaxLength(160) companyName?: string;
  @IsOptional() @IsString() @MaxLength(4_000) profileImage?: string;
  @IsString() @MaxLength(10_000) review!: string;
  @IsOptional() @IsNumber() rating?: number;
  @IsOptional() @IsInt() @Min(0) displayOrder?: number;
  @IsOptional() @IsString() status?: string;
}

export class FaqDto {
  @IsString() @MaxLength(500) question!: string;
  @IsString() @MaxLength(20_000) answer!: string;
  @IsOptional() @IsString() @MaxLength(120) category?: string;
  @IsOptional() @IsInt() @Min(0) displayOrder?: number;
  @IsOptional() @IsString() status?: string;
}

export class BlogPostDto {
  @IsString() @MaxLength(240) title!: string;
  @IsString() @MaxLength(240) slug!: string;
  @IsOptional() @IsString() @MaxLength(4_000) thumbnail?: string;
  @IsString() @MaxLength(100_000) content!: string;
  @IsOptional() @IsString() @MaxLength(160) author?: string;
  @IsOptional() @IsString() @MaxLength(240) seoTitle?: string;
  @IsOptional() @IsString() @MaxLength(320) seoDescription?: string;
  @IsOptional() @IsString() status?: string;
}

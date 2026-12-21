import { IsOptional, IsUUID } from 'class-validator';
import { PaginationQuery } from '#app/dto/common/pagination.js';

/** Largest page a voice list returns: picker option lists (voices, profiles, agents) load in one request. */
export const VOICE_LIST_MAX_PAGE_SIZE = 500;

/**
 * List query for Voice Platform tables: the standard one, but a page may hold up to 500 rows, because
 * the web app's voice, profile and agent pickers load every option at once (an ElevenLabs account
 * alone can have more than 100 voices).
 */
export class VoiceListQueryDto extends PaginationQuery(VOICE_LIST_MAX_PAGE_SIZE) {}

/** Knowledge sources and workflows, optionally of one department. */
export class CatalogListQueryDto extends VoiceListQueryDto {
  @IsOptional() @IsUUID()
  departmentId?: string;
}

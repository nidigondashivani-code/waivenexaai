import { PaginationQuery } from '#common/controllers/http/pagination.js';

/** Largest page a voice list returns: picker option lists (voices, profiles, agents) load in one request. */
export const VOICE_LIST_MAX_PAGE_SIZE = 500;

/**
 * List query for Voice Platform tables: the standard one, but a page may hold up to 500 rows, because
 * the web app's voice, profile and agent pickers load every option at once (an ElevenLabs account
 * alone can have more than 100 voices).
 */
export class VoiceListQueryDto extends PaginationQuery(VOICE_LIST_MAX_PAGE_SIZE) {}

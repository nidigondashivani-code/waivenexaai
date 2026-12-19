/** Shape placed on `req.user` by the authenticate middleware (sessions and personal access tokens). */
export interface AuthUser {
  id: string;
  email: string;
  /** Empty for personal access tokens. */
  sessionId: string;
}

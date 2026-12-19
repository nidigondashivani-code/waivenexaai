import jwt, { type JwtPayload, type SignOptions, type VerifyOptions } from 'jsonwebtoken';

/** Thin wrapper over jsonwebtoken, so signing and checking tokens happens in one place. */
export class JwtService {
  sign(payload: object, secret: string, options: SignOptions): string {
    return jwt.sign(payload, secret, options);
  }

  /** The verified claims, or null when the token is malformed, expired, or signed for someone else. */
  verify(token: string, secret: string, options: VerifyOptions): JwtPayload | null {
    try {
      const claims = jwt.verify(token, secret, options);
      return typeof claims === 'object' ? (claims as JwtPayload) : null;
    } catch {
      return null;
    }
  }

  /** Reads a token without checking it. Never use the result to authorize anything. */
  decode(token: string): string | JwtPayload | null {
    return jwt.decode(token);
  }
}

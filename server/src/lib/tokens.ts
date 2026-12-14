import jwt from "jsonwebtoken";
import { env } from "../env.js";

export interface TokenPayload {
  sub: string;
  type: "access";
}

export function signAccessToken(userId: string): string {
  return jwt.sign({ sub: userId, type: "access" }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions["expiresIn"],
    issuer: "orbit",
    audience: "orbit-desktop",
  });
}

export function verifyAccessToken(token: string): TokenPayload | null {
  try {
    const payload = jwt.verify(token, env.jwtSecret, {
      issuer: "orbit",
      audience: "orbit-desktop",
    }) as jwt.JwtPayload;
    if (typeof payload.sub !== "string" || payload.type !== "access") return null;
    return { sub: payload.sub, type: "access" };
  } catch {
    return null;
  }
}

import type { UserRow } from "./lib/models.js";

declare global {
  namespace Express {
    interface Request {
      user?: UserRow;
    }
  }
}

export {};

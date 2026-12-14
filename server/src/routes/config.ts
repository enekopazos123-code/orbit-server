import { Router } from "express";
import { env } from "../env.js";

export const configRouter = Router();

configRouter.get("/config", (_req, res) => {
  res.json({
    name: "Orbit",
    version: env.version,
    maxUploadMb: env.maxUploadMb,
    registrationEnabled: true,
  });
});

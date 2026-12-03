import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { NextFunction, Request, Response } from "express";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import type { ProjectData } from "../../src/shared/types.ts";

export interface AuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoURL: string;
  isAdmin: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

export const ADMIN_EMAIL = "valdiviant@gmail.com";

function ensureAdminAuthApp() {
  if (getApps().length === 0) {
    const configPath = resolve(process.cwd(), "firebase-applet-config.json");
    const raw = JSON.parse(readFileSync(configPath, "utf8")) as { projectId?: string };
    if (!raw.projectId) {
      throw new Error("Missing projectId in firebase-applet-config.json");
    }
    // Starter-tier compliant initialization: projectId only, no IAM service account lookups
    initializeApp({ projectId: raw.projectId });
  }
  return getAuth();
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required" });
  }

  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const decoded = await ensureAdminAuthApp().verifyIdToken(token);
    const email = typeof decoded.email === "string" ? decoded.email : "";
    const emailVerified = Boolean(decoded.email_verified);
    req.authUser = {
      uid: decoded.uid,
      email,
      emailVerified,
      displayName: typeof decoded.name === "string" ? decoded.name : email.split("@")[0] || "Author",
      photoURL: typeof decoded.picture === "string" ? decoded.picture : "",
      isAdmin: emailVerified && email.toLowerCase() === ADMIN_EMAIL,
    };
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired authentication token" });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const user = req.authUser;
  if (!user) {
    return res.status(401).json({ error: "Authentication required" });
  }
  if (!user.isAdmin || !user.emailVerified || user.email.toLowerCase() !== ADMIN_EMAIL) {
    return res.status(403).json({ error: "Administrator access required" });
  }
  return next();
}

export function canAccessProject(project: ProjectData, user: AuthUser): boolean {
  if (user.isAdmin) return true;
  return Boolean(project.ownerId && project.ownerId === user.uid);
}

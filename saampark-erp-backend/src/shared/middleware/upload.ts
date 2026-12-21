import fs from "fs";
import path from "path";
import crypto from "crypto";
import multer from "multer";
import { env } from "../../config/env";
import { AppError } from "../errors";

const ALLOWED_MIMES = new Set([
  "image/jpeg", "image/png", "image/webp", "image/gif",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
]);

const ALLOWED_MEDIA_MIMES = new Set([
  ...ALLOWED_MIMES,
  "audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave",
  "audio/ogg", "audio/webm", "audio/mp4", "audio/aac", "audio/x-m4a", "audio/m4a",
  "video/mp4", "video/webm", "video/ogg", "video/quicktime", "video/x-matroska", "video/3gpp",
]);

function buildStorage(folder: string) {
  const dir = path.resolve(process.cwd(), env.UPLOAD_ROOT, folder);
  fs.mkdirSync(dir, { recursive: true });

  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, dir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, "");
      const name = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`;
      cb(null, name);
    },
  });
}

export function createUploader(folder: string) {
  return multer({
    storage: buildStorage(folder),
    limits: { fileSize: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_MIMES.has(file.mimetype)) {
        cb(new AppError(400, `Unsupported file type: ${file.mimetype}`, "INVALID_FILE_TYPE"));
        return;
      }
      cb(null, true);
    },
  });
}

export function createMediaUploader(folder: string, maxMb = 50) {
  const limitMb = Math.max(env.MAX_UPLOAD_SIZE_MB, maxMb);
  return multer({
    storage: buildStorage(folder),
    limits: { fileSize: limitMb * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const baseMime = file.mimetype.split(";")[0].trim().toLowerCase();
      if (
        !ALLOWED_MEDIA_MIMES.has(baseMime) &&
        !baseMime.startsWith("image/") &&
        !baseMime.startsWith("audio/") &&
        !baseMime.startsWith("video/")
      ) {
        cb(new AppError(400, `Unsupported attachment type: ${file.mimetype}`, "INVALID_FILE_TYPE"));
        return;
      }
      cb(null, true);
    },
  });
}

export function classifyMediaType(mimeType: string): "image" | "audio" | "video" | "file" {
  const m = (mimeType || "").toLowerCase();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("audio/")) return "audio";
  if (m.startsWith("video/")) return "video";
  return "file";
}

export function toPublicUploadUrl(folder: string, filename: string): string {
  return `/uploads/${folder}/${filename}`;
}

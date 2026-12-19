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

export function createUploader(folder: string) {
  const dir = path.resolve(process.cwd(), env.UPLOAD_ROOT, folder);
  fs.mkdirSync(dir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, dir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, "");
      const name = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`;
      cb(null, name);
    },
  });

  return multer({
    storage,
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

export function toPublicUploadUrl(folder: string, filename: string): string {
  return `/uploads/${folder}/${filename}`;
}

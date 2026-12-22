import { classifyMediaType, toPublicUploadUrl } from "../../shared/middleware/upload";

export function serializeDeliverableProofs(files: Express.Multer.File[] | undefined) {
  if (!Array.isArray(files) || files.length === 0) return [];
  return files.map((f) => ({
    url: toPublicUploadUrl("deliverables", f.filename),
    fileName: f.originalname,
    mimeType: f.mimetype,
    mediaType: classifyMediaType(f.mimetype),
    sizeBytes: f.size,
  }));
}

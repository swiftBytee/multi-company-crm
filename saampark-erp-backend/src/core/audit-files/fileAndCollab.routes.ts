import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { requireAuth, requireAdminOrSuperAdmin, requireSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { createUploader, toPublicUploadUrl } from "../../shared/middleware/upload";
import { restoreEntity } from "./recycleBin.service";

const router = Router();
router.use(requireAuth);

const uploader = createUploader("attachments");

// --- File Attachments (Multer /uploads/attachments/...) ---
router.post(
  "/files/upload",
  uploader.single("file"),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) return res.status(400).json({ success: false, message: "No file uploaded" });
    const record = await req.tenantDb.fileAttachment.create({
      data: {
        uploadedById: req.user!.sub,
        entityType: String(req.body.entityType || "General"),
        entityId: String(req.body.entityId || "global"),
        fileName: file.originalname,
        fileUrl: toPublicUploadUrl("attachments", file.filename),
        mimeType: file.mimetype,
        fileSizeKb: Math.ceil(file.size / 1024),
      },
    });
    return sendSuccess(res, record, "File uploaded", 201);
  })
);

router.get("/files", asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.fileAttachment.findMany({
    where: {
      ...(req.query.entityType ? { entityType: String(req.query.entityType) } : {}),
      ...(req.query.entityId ? { entityId: String(req.query.entityId) } : {}),
    },
    orderBy: { createdAt: "desc" },
  });
  return sendSuccess(res, rows);
}));

// --- Calendar Events ---
router.get("/events", asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.calendarEvent.findMany({
    where: { userId: req.user!.sub },
    orderBy: { startAt: "asc" },
  });
  return sendSuccess(res, rows);
}));

router.post("/events", validateBody(z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  eventType: z.string().default("MEETING"),
  startAt: z.string(),
  endAt: z.string().optional(),
  relatedType: z.string().optional(),
  relatedId: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const row = await req.tenantDb.calendarEvent.create({
    data: {
      userId: req.user!.sub,
      title: req.body.title,
      description: req.body.description,
      eventType: req.body.eventType,
      startAt: new Date(req.body.startAt),
      endAt: req.body.endAt ? new Date(req.body.endAt) : null,
      relatedType: req.body.relatedType,
      relatedId: req.body.relatedId,
    },
  });
  return sendSuccess(res, row, "Event created", 201);
}));

// --- Personal Notes ---
router.get("/notes", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.userNote.findMany({
    where: { userId: req.user!.sub },
    orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
  }));
}));

router.post("/notes", validateBody(z.object({
  title: z.string().min(1),
  content: z.string(),
  colorTag: z.string().optional(),
  isPinned: z.boolean().default(false),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.userNote.create({ data: { userId: req.user!.sub, ...req.body } }), "Note saved", 201);
}));

// --- Internal Team Messages ---
router.get("/messages", asyncHandler(async (req, res) => {
  const peerId = req.query.peerId ? String(req.query.peerId) : undefined;
  const rows = await req.tenantDb.internalMessage.findMany({
    where: peerId
      ? {
          OR: [
            { senderId: req.user!.sub, receiverId: peerId },
            { senderId: peerId, receiverId: req.user!.sub },
          ],
        }
      : { OR: [{ senderId: req.user!.sub }, { receiverId: req.user!.sub }] },
    orderBy: { sentAt: "asc" },
    take: 200,
  });
  return sendSuccess(res, rows);
}));

router.post("/messages", validateBody(z.object({
  receiverId: z.string().uuid(),
  body: z.string().min(1),
})), asyncHandler(async (req, res) => {
  const msg = await req.tenantDb.internalMessage.create({
    data: { senderId: req.user!.sub, receiverId: req.body.receiverId, body: req.body.body },
  });
  return sendSuccess(res, msg, "Message sent", 201);
}));

// --- Activity Logs ---
router.get("/activity-logs", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 30)));
  const where = {
    ...(req.query.moduleCode ? { moduleCode: String(req.query.moduleCode) } : {}),
    ...(req.query.entityId ? { entityId: String(req.query.entityId) } : {}),
  };
  const [items, total] = await Promise.all([
    req.tenantDb.activityLog.findMany({
      where,
      include: { user: { select: { id: true, fullName: true, email: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    req.tenantDb.activityLog.count({ where }),
  ]);
  return sendSuccess(res, items, "Activity logs fetched", 200, { total, page, limit });
}));

// --- Recycle Bin ---
router.get("/recycle-bin", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.recycleBinEntry.findMany({
    where: {
      restoredAt: null,
      ...(req.query.moduleCode ? { moduleCode: String(req.query.moduleCode) } : {}),
    },
    orderBy: { deletedAt: "desc" },
  });
  return sendSuccess(res, rows);
}));

router.post("/recycle-bin/:id/restore", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await restoreEntity(req.tenantDb, req.params.id), "Record restored");
}));

router.delete("/recycle-bin/:id/purge", requireSuperAdmin, asyncHandler(async (req, res) => {
  await req.tenantDb.recycleBinEntry.delete({ where: { id: req.params.id } });
  return sendSuccess(res, { purged: true }, "Recycle bin index entry purged");
}));

export default router;

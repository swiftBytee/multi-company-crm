import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { toPublicUploadUrl } from "../../shared/middleware/upload";
import { restoreEntity } from "./recycleBin.service";

// --- File Attachments (Multer /uploads/attachments/...) ---
export const uploadFiles = asyncHandler(async (req, res) => {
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
  });

export const listFiles = asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.fileAttachment.findMany({
    where: {
      ...(req.query.entityType ? { entityType: String(req.query.entityType) } : {}),
      ...(req.query.entityId ? { entityId: String(req.query.entityId) } : {}),
    },
    include: { uploadedBy: { select: { id: true, fullName: true, avatarUrl: true } } },
    orderBy: { createdAt: "desc" },
  });
  return sendSuccess(res, rows);
});

export const deleteFiles = asyncHandler(async (req, res) => {
  await req.tenantDb.fileAttachment.delete({ where: { id: req.params.id } });
  return sendSuccess(res, { deleted: true }, "Attachment removed");
});

// --- Project & Digital Marketing Timesheets ---
export const listTimesheets = asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.workTimesheetLog.findMany({
    where: {
      ...(req.query.projectId ? { projectId: String(req.query.projectId) } : {}),
      ...(req.query.engagementId ? { engagementId: String(req.query.engagementId) } : {}),
      ...(req.query.userId ? { userId: String(req.query.userId) } : {}),
    },
    include: { user: { select: { id: true, fullName: true, avatarUrl: true } } },
    orderBy: [{ workDate: "desc" }, { createdAt: "desc" }],
  });
  return sendSuccess(res, rows);
});

export const createTimesheets = asyncHandler(async (req, res) => {
  let branchId: string | undefined = req.body.branchId;
  if (!branchId && req.body.projectId) {
    const p = await req.tenantDb.project.findUnique({ where: { id: req.body.projectId }, select: { branchId: true } });
    branchId = p?.branchId;
  }
  if (!branchId && req.body.engagementId) {
    const e = await req.tenantDb.serviceEngagement.findUnique({ where: { id: req.body.engagementId }, select: { branchId: true } });
    branchId = e?.branchId;
  }
  if (!branchId) {
    const hq = await req.tenantDb.branch.findFirst({ where: { isActive: true }, select: { id: true } });
    branchId = hq?.id;
  }
  if (!branchId) return res.status(400).json({ success: false, message: "Branch required" });

  const row = await req.tenantDb.workTimesheetLog.create({
    data: {
      branchId,
      projectId: req.body.projectId ?? null,
      engagementId: req.body.engagementId ?? null,
      userId: req.user!.sub,
      workDate: new Date(req.body.workDate),
      hours: req.body.hours,
      description: req.body.description,
      isBillable: req.body.isBillable,
    },
    include: { user: { select: { id: true, fullName: true, avatarUrl: true } } },
  });
  return sendSuccess(res, row, "Timesheet logged", 201);
});

export const deleteTimesheets = asyncHandler(async (req, res) => {
  await req.tenantDb.workTimesheetLog.delete({ where: { id: req.params.id } });
  return sendSuccess(res, { deleted: true }, "Timesheet deleted");
});

// --- Calendar Events ---
export const listEvents = asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.calendarEvent.findMany({
    where: { userId: req.user!.sub },
    orderBy: { startAt: "asc" },
  });
  return sendSuccess(res, rows);
});

export const createEvents = asyncHandler(async (req, res) => {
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
});

// --- Personal Notes ---
export const listNotes = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.userNote.findMany({
    where: { userId: req.user!.sub },
    orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
  }));
});

export const createNotes = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.userNote.create({ data: { userId: req.user!.sub, ...req.body } }), "Note saved", 201);
});

// --- Internal Team Messages ---
export const listMessages = asyncHandler(async (req, res) => {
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
});

export const createMessages = asyncHandler(async (req, res) => {
  const msg = await req.tenantDb.internalMessage.create({
    data: { senderId: req.user!.sub, receiverId: req.body.receiverId, body: req.body.body },
  });
  return sendSuccess(res, msg, "Message sent", 201);
});

// --- Activity Logs ---
export const listActivityLogs = asyncHandler(async (req, res) => {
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
});

// --- Recycle Bin ---
export const listRecycleBin = asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.recycleBinEntry.findMany({
    where: {
      restoredAt: null,
      ...(req.query.moduleCode ? { moduleCode: String(req.query.moduleCode) } : {}),
    },
    orderBy: { deletedAt: "desc" },
  });
  return sendSuccess(res, rows);
});

export const restoreRecycleBin = asyncHandler(async (req, res) => {
  return sendSuccess(res, await restoreEntity(req.tenantDb, req.params.id), "Record restored");
});

export const deleteRecycleBinPurge = asyncHandler(async (req, res) => {
  await req.tenantDb.recycleBinEntry.delete({ where: { id: req.params.id } });
  return sendSuccess(res, { purged: true }, "Recycle bin index entry purged");
});

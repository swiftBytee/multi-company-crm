import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { parsePagination, sendPaginated } from "../../shared/pagination";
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
  const p = parsePagination(req, { defaultLimit: 15 });
  const where = { ...(req.query.entityType ? { entityType: String(req.query.entityType) } : {}), ...(req.query.entityId ? { entityId: String(req.query.entityId) } : {}) };
  const [rows, total] = await Promise.all([
    req.tenantDb.fileAttachment.findMany({ where, include: { uploadedBy: { select: { id: true, fullName: true, avatarUrl: true } } }, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.fileAttachment.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const deleteFiles = asyncHandler(async (req, res) => {
  await req.tenantDb.fileAttachment.delete({ where: { id: req.params.id } });
  return sendSuccess(res, { deleted: true }, "Attachment removed");
});

// --- Project & Digital Marketing Timesheets ---
export const listTimesheets = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 20 });
  const where = { ...(req.query.projectId ? { projectId: String(req.query.projectId) } : {}), ...(req.query.engagementId ? { engagementId: String(req.query.engagementId) } : {}), ...(req.query.userId ? { userId: String(req.query.userId) } : {}) };
  const [rows, total] = await Promise.all([
    req.tenantDb.workTimesheetLog.findMany({ where, include: { user: { select: { id: true, fullName: true, avatarUrl: true } } }, orderBy: [{ workDate: "desc" }, { createdAt: "desc" }], skip: p.skip, take: p.take }),
    req.tenantDb.workTimesheetLog.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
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
  const p = parsePagination(req, { defaultLimit: 15 });
  const where = { userId: req.user!.sub };
  const [rows, total] = await Promise.all([
    req.tenantDb.calendarEvent.findMany({ where, orderBy: { startAt: "asc" }, skip: p.skip, take: p.take }),
    req.tenantDb.calendarEvent.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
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
  const p = parsePagination(req, { defaultLimit: 15 });
  const where = { userId: req.user!.sub };
  const [rows, total] = await Promise.all([
    req.tenantDb.userNote.findMany({ where, orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }], skip: p.skip, take: p.take }),
    req.tenantDb.userNote.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createNotes = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.userNote.create({ data: { userId: req.user!.sub, ...req.body } }), "Note saved", 201);
});

// --- Internal Team Messages ---
export const listMessages = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 20 });
  const peerId = req.query.peerId ? String(req.query.peerId) : undefined;
  const where = peerId
    ? { OR: [{ senderId: req.user!.sub, receiverId: peerId }, { senderId: peerId, receiverId: req.user!.sub }] }
    : { OR: [{ senderId: req.user!.sub }, { receiverId: req.user!.sub }] };
  const [rows, total] = await Promise.all([
    req.tenantDb.internalMessage.findMany({ where, orderBy: { sentAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.internalMessage.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createMessages = asyncHandler(async (req, res) => {
  const msg = await req.tenantDb.internalMessage.create({
    data: { senderId: req.user!.sub, receiverId: req.body.receiverId, body: req.body.body },
  });
  return sendSuccess(res, msg, "Message sent", 201);
});

// --- Activity Logs ---
export const listActivityLogs = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 20 });
  const where = {
    ...(req.query.moduleCode ? { moduleCode: String(req.query.moduleCode) } : {}),
    ...(req.query.entityId ? { entityId: String(req.query.entityId) } : {}),
    ...(p.search ? { OR: [{ moduleCode: { contains: p.search } }, { action: { contains: p.search } }, { description: { contains: p.search } }] } : {}),
  };
  const [items, total] = await Promise.all([
    req.tenantDb.activityLog.findMany({ where, include: { user: { select: { id: true, fullName: true, email: true } } }, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.activityLog.count({ where }),
  ]);
  return sendPaginated(res, items, total, p, undefined, "Activity logs fetched");
});

// --- Recycle Bin ---
export const listRecycleBin = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const where = {
    restoredAt: null,
    ...(req.query.moduleCode ? { moduleCode: String(req.query.moduleCode) } : {}),
    ...(p.search ? { OR: [{ moduleCode: { contains: p.search } }, { displayTitle: { contains: p.search } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    req.tenantDb.recycleBinEntry.findMany({ where, orderBy: { deletedAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.recycleBinEntry.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const restoreRecycleBin = asyncHandler(async (req, res) => {
  return sendSuccess(res, await restoreEntity(req.tenantDb, req.params.id), "Record restored");
});

export const deleteRecycleBinPurge = asyncHandler(async (req, res) => {
  await req.tenantDb.recycleBinEntry.delete({ where: { id: req.params.id } });
  return sendSuccess(res, { purged: true }, "Recycle bin index entry purged");
});

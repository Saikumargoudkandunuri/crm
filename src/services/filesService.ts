import { FileAttachmentType, FileRecord, User } from '../types/domain';
import { formatBytes, makeId } from '../utils/format';
import { processFileForStorage } from '../utils/imageCompression';
import { getFileBlob, putFileBlob } from '../utils/indexedDbFiles';
import { canEditLeadsAndLogCalls } from '../utils/rules';
import { loadDb, mutateDb, ServiceError, simLatency } from './storage';

/**
 * BACKEND CONTRACT: filesService
 * - Browser compresses raster images (EXIF fix, max 2000px long side, WebP/JPEG ~0.8, 400px thumb).
 * - PDFs are stored as uploaded.
 * - SERVER-SIDE PDF OPTIMIZATION WILL BE ADDED WITH THE BACKEND (Ghostscript/qpdf + AV scan).
 * - In production, swap IndexedDB blobs with S3 / R2 / Hostinger Object Storage + signed URLs.
 */

export interface UploadFileInput {
  file: File | Blob;
  fileName: string;
  leadId: string;
  customerId: string;
  quotationId?: string;
  projectId?: string;
  type: FileAttachmentType;
  note?: string;
}

export interface StorageStats {
  totalFiles: number;
  compressedImages: number;
  originalBytes: number;
  storedBytes: number;
  savedBytes: number;
  savedPercent: number;
}

const blobUrlCache = new Map<string, string>();

export const filesService = {
  async listFiles(filter?: { leadId?: string; quotationId?: string; projectId?: string }): Promise<FileRecord[]> {
    await simLatency(15);
    const db = loadDb();
    return db.files
      .filter((f) => {
        if (filter?.leadId && f.leadId !== filter.leadId) return false;
        if (filter?.quotationId && f.quotationId !== filter.quotationId) return false;
        if (filter?.projectId && f.projectId !== filter.projectId) return false;
        return true;
      })
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
  },

  async uploadFile(input: UploadFileInput, actor: User): Promise<FileRecord> {
    if (!canEditLeadsAndLogCalls(actor.role) && actor.role !== 'Designer' && actor.role !== 'Accounts') {
      throw new ServiceError('PERMISSION_DENIED', `${actor.role} cannot upload files.`);
    }

    const processed = await processFileForStorage(input.file);
    const db = loadDb();
    const dup = db.files.find((f) => f.hash === processed.hash && f.leadId === input.leadId);
    if (dup) {
      throw new ServiceError(
        'DUPLICATE_FILE',
        `Duplicate file detected: "${dup.name}" already has the exact same content hash.`
      );
    }

    const id = makeId('file');
    await putFileBlob(id, processed.blob);
    if (processed.thumbBlob) {
      await putFileBlob(`${id}_thumb`, processed.thumbBlob);
    }

    const record: FileRecord = {
      id,
      leadId: input.leadId,
      customerId: input.customerId,
      quotationId: input.quotationId,
      projectId: input.projectId,
      type: input.type,
      name: input.fileName,
      mimeType: processed.mimeType,
      originalSizeBytes: processed.originalSizeBytes,
      storedSizeBytes: processed.storedSizeBytes,
      width: processed.width,
      height: processed.height,
      hash: processed.hash,
      storageKind: 'indexeddb',
      thumbUrl: processed.thumbDataUrl,
      uploadedById: actor.id,
      uploadedAt: new Date().toISOString(),
      note: input.note,
    };

    mutateDb((d) => {
      d.files.unshift(record);
      const lead = d.leads.find((l) => l.id === input.leadId);
      if (lead && input.type === 'House plan / floor plan' && !lead.milestones.includes('House plan received')) {
        lead.milestones.push('House plan received');
      }
      const compressionNote = processed.wasCompressed
        ? `Compressed ${formatBytes(processed.originalSizeBytes)} → ${formatBytes(processed.storedSizeBytes)}`
        : `Stored ${formatBytes(processed.storedSizeBytes)}${processed.mimeType === 'application/pdf' ? ' (server-side PDF optimization pending backend)' : ''}`;

      d.timeline.push({
        id: makeId('ev'),
        leadId: input.leadId,
        projectId: input.projectId,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        category: 'Files',
        type: input.type === 'House plan / floor plan' ? 'house_plan_received' : 'file_added',
        summary: `Added ${input.type}: ${input.fileName}`,
        detail: compressionNote,
        source: typeof window !== 'undefined' && window.innerWidth < 768 ? 'mobile' : 'web',
        createdAt: new Date().toISOString(),
      });
    });

    return record;
  },

  async resolveFileUrl(record: FileRecord): Promise<string | null> {
    if (record.storageKind === 'asset' || record.storageKind === 'svg_inline') {
      return record.assetUrl || record.thumbUrl || null;
    }
    const cached = blobUrlCache.get(record.id);
    if (cached) return cached;
    const blob = await getFileBlob(record.id);
    if (!blob) return record.thumbUrl || null;
    const url = URL.createObjectURL(blob);
    blobUrlCache.set(record.id, url);
    return url;
  },

  async getStorageStats(): Promise<StorageStats> {
    await simLatency(10);
    const db = loadDb();
    let originalBytes = 0;
    let storedBytes = 0;
    let compressedImages = 0;
    for (const f of db.files) {
      originalBytes += f.originalSizeBytes;
      storedBytes += f.storedSizeBytes;
      if (f.storedSizeBytes < f.originalSizeBytes) compressedImages++;
    }
    const savedBytes = Math.max(0, originalBytes - storedBytes);
    const savedPercent = originalBytes > 0 ? Math.round((savedBytes / originalBytes) * 100) : 0;
    return {
      totalFiles: db.files.length,
      compressedImages,
      originalBytes,
      storedBytes,
      savedBytes,
      savedPercent,
    };
  },
};

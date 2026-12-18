-- Multi-camera colour match audit action (docs/editor-production-gaps.md Gap 2).
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_EDITOR_CAMERA_MATCHED';

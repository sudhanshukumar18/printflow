import { getAdminDb, getAdminStorage } from "../firebase-admin";
import { serverLogger } from "../logger";

export type BackgroundJobName =
  | "EXPIRED_DOCUMENT_CLEANUP"
  | "EXPIRY_REMINDER_SCAN"
  | "DAILY_SUMMARY_SNAPSHOT";

export interface JobExecutionResult {
  jobKey: string;
  jobName: BackgroundJobName;
  status: "COMPLETED" | "SKIPPED_ALREADY_RUNNING" | "SKIPPED_ALREADY_DONE" | "FAILED";
  processedCount: number;
  failedCount: number;
  durationMs: number;
  error?: string;
}

/**
 * Executes an idempotent scheduled maintenance job guarded by a Firestore lock document
 * (`backgroundJobs/{jobKey}`) so duplicate cron triggers never double-process.
 */
export async function runIdempotentBackgroundJob(params: {
  jobName: BackgroundJobName;
  periodKey: string; // e.g. "2026-12-20T06" for hourly or "2026-12-20" for daily
  retryCount?: number;
}): Promise<JobExecutionResult> {
  const startedAtMs = Date.now();
  const jobKey = `${params.jobName}_${params.periodKey}`;
  const db = getAdminDb();

  if (!db) {
    return {
      jobKey,
      jobName: params.jobName,
      status: "FAILED",
      processedCount: 0,
      failedCount: 0,
      durationMs: Date.now() - startedAtMs,
      error: "Firebase Admin DB not configured",
    };
  }

  const jobRef = db.collection("backgroundJobs").doc(jobKey);
  const now = new Date().toISOString();

  // Acquire idempotent lock in a Firestore transaction
  const lockOutcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(jobRef);
    if (snap.exists) {
      const data = snap.data() as { status?: string; attempts?: number };
      if (data.status === "COMPLETED") return "ALREADY_DONE" as const;
      if (data.status === "RUNNING") return "ALREADY_RUNNING" as const;
      tx.update(jobRef, {
        status: "RUNNING",
        attempts: (data.attempts || 0) + 1,
        startedAt: now,
        updatedAt: now,
      });
      return "ACQUIRED" as const;
    }

    tx.set(jobRef, {
      id: jobKey,
      jobName: params.jobName,
      periodKey: params.periodKey,
      status: "RUNNING",
      attempts: 1,
      startedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    return "ACQUIRED" as const;
  });

  if (lockOutcome === "ALREADY_DONE") {
    return {
      jobKey,
      jobName: params.jobName,
      status: "SKIPPED_ALREADY_DONE",
      processedCount: 0,
      failedCount: 0,
      durationMs: Date.now() - startedAtMs,
    };
  }

  if (lockOutcome === "ALREADY_RUNNING") {
    return {
      jobKey,
      jobName: params.jobName,
      status: "SKIPPED_ALREADY_RUNNING",
      processedCount: 0,
      failedCount: 0,
      durationMs: Date.now() - startedAtMs,
    };
  }

  let processedCount = 0;
  let failedCount = 0;

  try {
    if (params.jobName === "EXPIRED_DOCUMENT_CLEANUP") {
      const cutoffIso = new Date().toISOString();
      const expiredDocsSnap = await db
        .collection("customerDocuments")
        .where("deletedAt", "==", null)
        .where("retentionDeleteAt", "<=", cutoffIso)
        .limit(50)
        .get()
        .catch(() => null);

      const storage = getAdminStorage();
      const bucket = storage?.bucket();

      if (expiredDocsSnap && !expiredDocsSnap.empty) {
        for (const docSnap of expiredDocsSnap.docs) {
          try {
            const docData = docSnap.data() as { storagePath?: string; maskedPreviewPath?: string };
            if (bucket && docData.storagePath) {
              await bucket.file(docData.storagePath).delete({ ignoreNotFound: true });
            }
            if (bucket && docData.maskedPreviewPath) {
              await bucket.file(docData.maskedPreviewPath).delete({ ignoreNotFound: true });
            }
            await docSnap.ref.update({
              deletedAt: cutoffIso,
              deletionReason: "RETENTION_EXPIRED",
              updatedAt: cutoffIso,
            });
            processedCount++;
          } catch (itemErr) {
            failedCount++;
            serverLogger.warn(
              { jobKey, docId: docSnap.id, err: itemErr instanceof Error ? itemErr.message : String(itemErr) },
              "Partial failure during expired document cleanup"
            );
          }
        }
      }
    } else if (params.jobName === "EXPIRY_REMINDER_SCAN") {
      // Scans up to 50 documents expiring within the next 7 days without exposing sensitive contents
      const inSevenDays = new Date(Date.now() + 7 * 86400000).toISOString();
      const expiringSnap = await db
        .collection("customerDocuments")
        .where("expiresAt", "<=", inSevenDays)
        .limit(50)
        .get()
        .catch(() => null);
      processedCount = expiringSnap?.size || 0;
    }

    const finishedAt = new Date().toISOString();
    await jobRef.update({
      status: "COMPLETED",
      processedCount,
      failedCount,
      completedAt: finishedAt,
      updatedAt: finishedAt,
    });

    return {
      jobKey,
      jobName: params.jobName,
      status: "COMPLETED",
      processedCount,
      failedCount,
      durationMs: Date.now() - startedAtMs,
    };
  } catch (err) {
    const failedAt = new Date().toISOString();
    const message = err instanceof Error ? err.message : "Job execution error";
    await jobRef.update({
      status: "FAILED",
      error: message,
      processedCount,
      failedCount,
      updatedAt: failedAt,
    }).catch(() => {});

    return {
      jobKey,
      jobName: params.jobName,
      status: "FAILED",
      processedCount,
      failedCount,
      durationMs: Date.now() - startedAtMs,
      error: message,
    };
  }
}

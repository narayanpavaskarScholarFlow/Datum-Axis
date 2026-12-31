'use client';
/**
 * @fileOverview Institutional Audit Logging Node
 * Provides non-blocking synchronization of user activities to the central ledger.
 */
import { collection, addDoc, serverTimestamp, Firestore } from 'firebase/firestore';

export type LogSeverity = 'INFO' | 'WARNING' | 'ALERT';

export interface UserActivityLog {
  userName?: string;
  userRole?: string;
  module: string;
  action: string;
  recordId?: string;
  details?: string;
  severity: LogSeverity;
  sourceCollection?: string; // e.g., 'customers'
  deletedData?: any; // Full snapshot for RESTORE protocol
  isRestored?: boolean;
}

/**
 * Reusable helper to record system interactions.
 * Wrapped in try/catch to ensure audit failures never interrupt the primary UI thread.
 * Always uses addDoc for unique ID generation.
 */
export async function logUserActivity(db: Firestore, log: UserActivityLog) {
  try {
    if (!db) return;
    
    // Safety Node: Strip any existing ID to prevent "Document already exists" collisions
    const { id: _, ...cleanLog } = (log as any);

    const payload = {
      ...cleanLog,
      timestamp: serverTimestamp()
    };

    if (log.action === 'DELETE') {
      payload.isRestored = false;
    }

    // Strictly Non-Blocking: Fire and forget
    addDoc(collection(db, 'audit_logs'), payload).catch((err) => {
      console.error('Audit log background failure:', err);
    });
  } catch (error) {
    // Fail-Safe: Ensure the primary app lifecycle is never interrupted by logging issues
    console.error('Audit log skipped:', error);
  }
}

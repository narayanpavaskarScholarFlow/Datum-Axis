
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
 */
export async function logUserActivity(db: Firestore, log: UserActivityLog) {
  try {
    if (!db) return;
    
    const finalLog = {
      ...log,
      timestamp: serverTimestamp()
    };

    if (log.action === 'DELETE') {
      finalLog.isRestored = false;
    }

    // Non-blocking call: we don't await this in the UI thread
    addDoc(collection(db, 'audit_logs'), finalLog);
  } catch (error) {
    console.warn('[AUDIT_PROTOCOL_FAILURE]', error);
  }
}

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
}

/**
 * Reusable helper to record system interactions.
 * Wrapped in try/catch to ensure audit failures never interrupt the primary UI thread.
 */
export async function logUserActivity(db: Firestore, log: UserActivityLog) {
  try {
    if (!db) return;
    // Non-blocking call: we don't await this in the UI thread
    addDoc(collection(db, 'audit_logs'), {
      ...log,
      timestamp: serverTimestamp()
    });
  } catch (error) {
    console.warn('[AUDIT_PROTOCOL_FAILURE]', error);
  }
}

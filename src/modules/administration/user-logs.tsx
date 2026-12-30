
"use client";

import { useState, useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { 
  History, 
  Search, 
  Download, 
  ShieldAlert, 
  Info, 
  AlertTriangle,
  Filter,
  User,
  LayoutGrid,
  Zap,
  Trash2,
  FileText,
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
  X,
  ArrowRight,
  Loader2,
  Lock
} from 'lucide-react';
import { AuditLog } from '@/lib/types';
import { cn, erpRecoveryProtocol } from '@/lib/utils';
import { useFirestore, useCollection, useMemoFirebase, useFirebase } from '@/firebase';
import { collection, query, orderBy, limit, doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { format, isValid } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import { logUserActivity } from '@/firebase/audit-logs';

/**
 * Institutional Date Parser
 * Safely converts Firestore Timestamps or strings to formatted display nodes.
 */
function formatLogDate(ts: any, pattern: string) {
  if (!ts) return '---';
  let date: Date;
  
  if (ts && typeof ts.toDate === 'function') {
    date = ts.toDate();
  } else if (ts && ts.seconds !== undefined) {
    date = new Date(ts.seconds * 1000);
  } else {
    date = new Date(ts);
  }
  
  if (!isValid(date)) return '---';
  return format(date, pattern);
}

export function UserLogs() {
  const db = useFirestore();
  const { user: authUser } = useFirebase();
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  
  // Restore State
  const [restoreTarget, setRestoreTarget] = useState<AuditLog | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  // Identity Check
  const usersQuery = useMemoFirebase(() => collection(db, 'users'), [db]);
  const { data: users } = useCollection<any>(usersQuery);
  const currentUserNode = useMemo(() => users?.find(u => u.id === authUser?.uid), [users, authUser]);
  
  // Case-insensitive Admin Check for Restore Feature
  const isAuthorizedToRestore = useMemo(() => {
    if (!currentUserNode) return false;
    if (currentUserNode.id === 'admin-master-node') return true;
    return String(currentUserNode.role || '').toUpperCase().includes('ADMIN');
  }, [currentUserNode]);

  const logsQuery = useMemoFirebase(() => 
    query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc'), limit(1000)),
    [db]
  );
  
  const { data: allLogs, isLoading } = useCollection<AuditLog>(logsQuery as any);

  const filteredLogs = useMemo(() => {
    if (!allLogs) return [];
    return allLogs.filter(log => {
      const matchesSearch = (log.user || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (log.action || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (log.details || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (log.recordId || '').toLowerCase().includes(searchTerm.toLowerCase());
      const matchesSeverity = severityFilter === 'ALL' || (log as any).severity === severityFilter;
      return matchesSearch && matchesSeverity;
    });
  }, [allLogs, searchTerm, severityFilter]);

  const kpis = useMemo(() => {
    return {
      total: filteredLogs.length,
      updates: filteredLogs.filter(l => l.action.includes('UPDATE') || l.action.includes('CREATE')).length,
      deletions: filteredLogs.filter(l => l.action === 'DELETE').length,
      alerts: filteredLogs.filter(l => (l as any).severity === 'ALERT').length
    };
  }, [filteredLogs]);

  const handleExecuteRestore = async () => {
    if (!restoreTarget || !restoreTarget.sourceCollection || !restoreTarget.deletedData || !restoreTarget.recordId) return;
    
    setIsRestoring(true);
    try {
      // 1. Restore the original record
      const targetRef = doc(db, restoreTarget.sourceCollection, restoreTarget.recordId);
      await setDoc(targetRef, restoreTarget.deletedData, { merge: true });

      // 2. Mark the log as restored
      const logRef = doc(db, 'audit_logs', restoreTarget.id);
      await updateDoc(logRef, {
        isRestored: true,
        restoredBy: currentUserNode?.name || 'Admin',
        restoredAt: serverTimestamp()
      });

      // 3. Log the restoration event
      logUserActivity(db, {
        userName: currentUserNode?.name,
        userRole: currentUserNode?.role,
        module: restoreTarget.module || 'System',
        action: 'RESTORE',
        recordId: restoreTarget.recordId,
        details: `Restored deleted record back to ${restoreTarget.sourceCollection} collection.`,
        severity: 'INFO'
      });

      toast({ title: "Fidelity Restored", description: `Record ${restoreTarget.recordId} has been recovered.` });
      setRestoreTarget(null);
    } catch (err: any) {
      toast({ variant: "destructive", title: "Restoration Failed", description: err.message });
    } finally {
      setIsRestoring(false);
      erpRecoveryProtocol();
    }
  };

  const exportCSV = () => {
    const headers = ["Timestamp", "User", "Action", "Module", "Record ID", "Severity", "Details"];
    const rows = filteredLogs.map(l => [
      formatLogDate(l.timestamp, 'yyyy-MM-dd HH:mm:ss'),
      l.user,
      l.action,
      (l as any).module || '---',
      l.recordId || '---',
      (l as any).severity || 'INFO',
      `"${(l.details || '').replace(/"/g, '""')}"`
    ]);
    const csvContent = [headers, ...rows].map(e => e.join(",")).join("\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `Institutional_Audit_Ledger_${format(new Date(), 'yyyyMMdd')}.csv`;
    link.click();
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-700 font-body pb-20 overflow-x-hidden">
      <header className="flex flex-col md:flex-row justify-between items-center gap-6 px-4 no-print">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3 text-primary font-bold text-xs uppercase tracking-[0.3em]">
            <History className="h-4 w-4" />
            Governance Matrix
          </div>
          <h2 className="text-3xl font-display font-bold text-[#001F3D] uppercase tracking-tight">Institutional Audit Logs</h2>
        </div>
        <Button onClick={exportCSV} variant="outline" className="rounded-xl h-11 px-8 font-bold uppercase text-[10px] tracking-widest gap-2 bg-white shadow-sm border-slate-200">
          <Download className="h-4 w-4" /> Export CSV Ledger
        </Button>
      </header>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 px-4">
        {[
          { label: 'Total Logs', val: kpis.total, color: 'text-[#001F3D]', bg: 'bg-slate-50' },
          { label: 'Updates / Creates', val: kpis.updates, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'Deletions', val: kpis.deletions, color: 'text-rose-600', bg: 'bg-rose-50' },
          { label: 'Critical Alerts', val: kpis.alerts, color: 'text-red-700', bg: 'bg-red-50' },
        ].map(item => (
          <Card key={item.label} className="p-6 bg-white border-slate-200 shadow-sm flex flex-col justify-between rounded-2xl">
            <p className="text-[8px] font-black uppercase text-slate-400 tracking-widest">{item.label}</p>
            <p className={cn("text-2xl font-display font-black mt-2", item.color)}>{item.val}</p>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden border-slate-200 bg-white shadow-2xl rounded-[2rem] mx-4">
        <div className="p-8 border-b border-slate-100 bg-slate-50/50 flex flex-col md:flex-row items-center gap-6">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-300" />
            <Input 
              placeholder="Search user, record, or action..." 
              className="pl-12 h-12 bg-white border-slate-200 rounded-xl text-xs font-bold uppercase"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-4 w-full md:w-auto">
            <Select value={severityFilter} onValueChange={setSeverityFilter}>
              <SelectTrigger className="w-full md:w-48 h-12 bg-white rounded-xl border-slate-200 text-[10px] font-bold uppercase shadow-sm">
                <SelectValue placeholder="Severity" />
              </SelectTrigger>
              <SelectContent className="rounded-xl border-slate-100 shadow-2xl">
                <SelectItem value="ALL" className="text-[10px] font-bold uppercase py-2">ALL_SEVERITIES</SelectItem>
                <SelectItem value="INFO" className="text-[10px] font-bold uppercase py-2">INFO</SelectItem>
                <SelectItem value="WARNING" className="text-[10px] font-bold uppercase py-2">WARNING</SelectItem>
                <SelectItem value="ALERT" className="text-[10px] font-bold uppercase py-2 text-red-600">ALERT</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table className="min-w-[1200px]">
            <TableHeader className="bg-slate-50/50 border-b border-slate-100">
              <TableRow>
                <TableHead className="px-8 py-5 text-[10px] font-black uppercase text-slate-400 w-48">Timestamp Node</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 w-48">Personnel</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 w-48">Action / Module</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-center w-32">Severity</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400">Technical Details</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-center w-32">Record ID</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-right px-8 w-48">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredLogs.map((log, idx) => (
                <TableRow key={log.id || idx} className="h-20 border-b border-slate-50 hover:bg-slate-50/30 transition-all group">
                  <TableCell className="px-8">
                    <div className="flex flex-col">
                      <span className="text-[11px] font-bold text-slate-600">{formatLogDate(log.timestamp, 'dd MMM yyyy')}</span>
                      <span className="text-[9px] font-code text-slate-300 uppercase mt-0.5">{formatLogDate(log.timestamp, 'HH:mm:ss')}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="h-8 w-8 rounded-lg bg-slate-100 flex items-center justify-center text-[10px] font-black text-slate-400 border border-slate-200">{log.user?.[0] || 'S'}</div>
                      <span className="text-xs font-bold text-slate-700 uppercase truncate max-w-[140px]">{log.user}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[11px] font-black text-[#001F3D] uppercase tracking-tight">{log.action}</span>
                      <span className="text-[8px] text-slate-400 font-bold uppercase tracking-widest">{log.module || '---'}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge className={cn(
                      "text-[8px] font-black uppercase px-3 py-1 rounded-none",
                      log.severity === 'ALERT' ? "bg-red-600 text-white" :
                      log.severity === 'WARNING' ? "bg-amber-100 text-amber-800 border border-amber-200" :
                      "bg-slate-100 text-slate-400"
                    )}>
                      {log.severity || 'INFO'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <p className="text-[10px] text-slate-500 font-medium leading-relaxed max-w-md line-clamp-1 italic">{(log.details || '').replace(/^"(.*)"$/, '$1')}</p>
                  </TableCell>
                  <TableCell className="text-center">
                    <span className="font-code text-[10px] font-bold text-primary uppercase">{log.recordId || '---'}</span>
                  </TableCell>
                  <TableCell className="text-right px-8">
                     <div className="flex justify-end gap-2">
                       {log.action === 'DELETE' ? (
                         <>
                           {isAuthorizedToRestore ? (
                             <>
                               {log.isRestored ? (
                                 <Badge className="bg-emerald-50 text-emerald-700 border-emerald-100 text-[8px] font-black uppercase px-3 py-1 gap-1">
                                   <CheckCircle2 className="h-2.5 w-2.5" /> RESTORED
                                 </Badge>
                               ) : log.deletedData ? (
                                 <Button 
                                   onClick={() => setRestoreTarget(log)}
                                   className="h-8 bg-[#0B3B73] hover:bg-[#0B3B73]/90 text-white text-[8px] font-black uppercase tracking-widest gap-2 px-4 rounded shadow-lg transition-all"
                                 >
                                   <RotateCcw className="h-3 w-3" /> RESTORE
                                 </Button>
                               ) : (
                                 <Badge variant="outline" className="bg-slate-50 text-slate-400 border-slate-200 text-[8px] font-black uppercase px-3 py-1">
                                   NO SNAPSHOT
                                 </Badge>
                               )}
                             </>
                           ) : (
                             <Lock className="h-3 w-3 text-slate-200" />
                           )}
                         </>
                       ) : (
                         <div className="w-4 h-4" /> 
                       )}
                     </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* RESTORE CONFIRMATION DIALOG */}
      <Dialog open={!!restoreTarget} onOpenChange={(o) => !o && setRestoreTarget(null)}>
        <DialogContent className="max-w-md bg-white border-none shadow-2xl rounded-none p-0 overflow-hidden">
           <DialogHeader className="p-10 bg-[#001F3D] text-white flex flex-row items-center gap-6">
              <div className="p-3 bg-white/10 rounded-2xl">
                 <RotateCcw className="h-10 w-10 text-primary" />
              </div>
              <div>
                 <DialogTitle className="text-2xl font-display font-black uppercase tracking-tight">Recovery Protocol</DialogTitle>
                 <DialogDescription className="text-white/40 font-bold uppercase text-[9px] tracking-widest mt-1">Identity Restoration Hub</DialogDescription>
              </div>
           </DialogHeader>

           <div className="p-10 space-y-8">
              <div className="p-6 bg-slate-50 border border-slate-100 rounded-none space-y-2">
                 <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Target Document</p>
                 <div className="flex items-center justify-between">
                    <h4 className="text-xl font-display font-black text-[#001F3D] uppercase">#{restoreTarget?.recordId}</h4>
                    <Badge variant="outline" className="text-[8px] font-bold uppercase border-slate-200 text-slate-400">{restoreTarget?.module}</Badge>
                 </div>
              </div>
              
              <p className="text-sm font-medium text-slate-600 leading-relaxed uppercase">
                Authorize the restoration of this node back to the <b>{restoreTarget?.sourceCollection}</b> master ledger? This will overwrite any existing record with the same identity.
              </p>

              <div className="flex gap-4">
                 <Button variant="ghost" disabled={isRestoring} className="flex-1 h-14 rounded-none font-black uppercase text-[10px] text-slate-400" onClick={() => setRestoreTarget(null)}>Abort</Button>
                 <Button 
                   disabled={isRestoring}
                   className="flex-1 bg-[#001F3D] text-white rounded-none h-14 font-black uppercase text-[10px] shadow-xl flex gap-3"
                   onClick={handleExecuteRestore}
                 >
                    {isRestoring ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                    Confirm Restore
                 </Button>
              </div>
           </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

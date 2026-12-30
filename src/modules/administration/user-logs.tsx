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
  FileText
} from 'lucide-react';
import { AuditLog } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, limit } from 'firebase/firestore';
import { format, isValid } from 'date-fns';

/**
 * User Logs Dashboard
 * Accessible exclusively to Master Admin node.
 * Provides a high-fidelity audit trail of all institutional mutations.
 */
export function UserLogs() {
  const db = useFirestore();
  const [searchTerm, setSearchTerm] = useState('');
  const [severityFilter, setSeverityFilter] = useState('ALL');

  const logsQuery = useMemoFirebase(() => 
    query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc'), limit(1000)),
    [db]
  );
  
  const { data: allLogs, isLoading } = useCollection<AuditLog>(logsQuery as any);

  /**
   * Institutional Date Parser
   * Safely converts Firestore Timestamps or strings to formatted display nodes.
   */
  const formatLogDate = (ts: any, pattern: string) => {
    if (!ts) return '---';
    let date: Date;
    
    // Handle Firestore Timestamp objects
    if (typeof ts.toDate === 'function') {
      date = ts.toDate();
    } else if (ts?.seconds !== undefined) {
      date = new Date(ts.seconds * 1000);
    } else {
      date = new Date(ts);
    }
    
    if (!isValid(date)) return '---';
    return format(date, pattern);
  };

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
    if (!filteredLogs) return { total: 0, updates: 0, deletions: 0, alerts: 0 };
    return {
      total: filteredLogs.length,
      updates: filteredLogs.filter(l => l.action.includes('UPDATE') || l.action.includes('CREATE')).length,
      deletions: filteredLogs.filter(l => l.action.includes('DELETE') || l.action.includes('PURGE')).length,
      alerts: filteredLogs.filter(l => (l as any).severity === 'ALERT').length
    };
  }, [filteredLogs]);

  const exportCSV = () => {
    const headers = ["Timestamp", "User", "Module", "Action", "Record ID", "Severity", "Details"];
    const rows = filteredLogs.map(l => [
      formatLogDate(l.timestamp, 'yyyy-MM-dd HH:mm:ss'),
      l.user,
      (l as any).module || '---',
      l.action,
      l.recordId || '---',
      (l as any).severity || 'INFO',
      `"${(l.details || '').replace(/"/g, '""')}"`
    ]);
    const csvContent = [headers, ...rows].map(e => e.join(",")).join("\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `Audit_Log_${format(new Date(), 'yyyyMMdd')}.csv`;
    link.click();
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-700 font-body pb-20">
      <header className="flex flex-col md:flex-row justify-between items-center gap-6 px-2">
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

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 px-1">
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

      <Card className="overflow-hidden border-slate-200 bg-white shadow-2xl rounded-[2rem]">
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
          <Table>
            <TableHeader className="bg-slate-50/50 border-b border-slate-100">
              <TableRow>
                <TableHead className="px-8 py-5 text-[10px] font-black uppercase text-slate-400 w-48">Timestamp Node</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 w-48">Personnel</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 w-48">Action / Module</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 text-center w-32">Severity</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400">Technical Details</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 text-right px-8 w-32">Record ID</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredLogs.map((log, idx) => (
                <TableRow key={log.id || idx} className="h-20 border-b border-slate-50 hover:bg-slate-50/30 transition-all">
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
                      <span className="text-[8px] text-slate-400 font-bold uppercase tracking-widest">{(log as any).module || '---'}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge className={cn(
                      "text-[8px] font-black uppercase px-3 py-1 rounded-none",
                      (log as any).severity === 'ALERT' ? "bg-red-600 text-white" :
                      (log as any).severity === 'WARNING' ? "bg-amber-50 text-white" :
                      "bg-slate-100 text-slate-400"
                    )}>
                      {(log as any).severity || 'INFO'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <p className="text-[10px] text-slate-500 font-medium leading-relaxed max-w-md line-clamp-1 italic">{(log.details || '').replace(/^"(.*)"$/, '$1')}</p>
                  </TableCell>
                  <TableCell className="text-right px-8">
                    <span className="font-code text-[10px] font-bold text-primary uppercase">{log.recordId || '---'}</span>
                  </TableCell>
                </TableRow>
              ))}
              {filteredLogs.length === 0 && !isLoading && (
                <TableRow>
                  <TableCell colSpan={6} className="h-96 text-center">
                    <div className="flex flex-col items-center justify-center opacity-30 py-10">
                      <div className="p-10 bg-slate-50 rounded-[3rem] mb-6">
                        <History className="h-16 w-16 text-slate-300" />
                      </div>
                      <p className="text-sm font-bold uppercase tracking-widest text-slate-400">No audit entries discovered</p>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}

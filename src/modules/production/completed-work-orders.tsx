
"use client";

import { useState, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Order, BillingRecord, SystemUser, TaskHistoryEntry } from '@/lib/types';
import { Input } from '@/components/ui/input';
import { 
  Search, 
  History, 
  MoreVertical, 
  RotateCcw, 
  AlertTriangle, 
  ShieldCheck, 
  X, 
  FileText, 
  CheckCircle2, 
  DollarSign, 
  Clock,
  Eye,
  XCircle,
  Loader2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import { cn, erpRecoveryProtocol } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { DatePicker } from '@/components/ui/date-picker';
import { useFirestore, useFirebase, updateDocumentNonBlocking } from '@/firebase';
import { doc, serverTimestamp, arrayUnion } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { logUserActivity } from '@/firebase/audit-logs';
import { format } from 'date-fns';

interface CompletedWorkOrdersProps {
  orders: Order[];
  billing: BillingRecord[];
  users: SystemUser[];
  onNavigateToOperations?: (orderId: string) => void;
}

export function CompletedWorkOrders({ orders, billing, users, onNavigateToOperations }: CompletedWorkOrdersProps) {
  const db = useFirestore();
  const { user: authUser } = useFirebase();
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  
  // Rework Modal State
  const [isReworkModalOpen, setIsReworkModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [reworkReason, setReworkReason] = useState('');
  const [reworkTargetDate, setReworkTargetDate] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const currentUserNode = users.find(u => u.id === (authUser?.uid));
  const isMasterAdmin = currentUserNode?.role === 'Master Admin' || currentUserNode?.role === 'Super Master Admin' || currentUserNode?.id === 'admin-master-node';

  const completedOrders = useMemo(() => {
    return orders.filter(order => {
      const isCompleted = order.status === 'Completed' || order.status === 'COMPLETED' || order.status === 'Delivered';
      const matchesSearch = (order.id || '').includes(searchTerm) || 
                           (order.customer || '').toLowerCase().includes(searchTerm.toLowerCase());
      return isCompleted && matchesSearch;
    }).sort((a, b) => {
      const dateA = a.completedAt?.seconds ? a.completedAt.seconds : new Date(a.completedAt || 0).getTime();
      const dateB = b.completedAt?.seconds ? b.completedAt.seconds : new Date(b.completedAt || 0).getTime();
      return dateB - dateA;
    });
  }, [orders, searchTerm]);

  const orderExpensesMap = useMemo(() => {
    const map: Record<string, number> = {};
    billing.forEach(r => {
      if (r.orderId && (r.type === 'purchase_invoice' || r.type === 'outward_payment')) {
        map[r.orderId] = (map[r.orderId] || 0) + (r.amount || 0);
      }
    });
    return map;
  }, [billing]);

  const handleRequestRework = async () => {
    if (!selectedOrder || !reworkReason.trim()) {
      toast({ variant: "destructive", title: "Reason Required", description: "Technical justification is mandatory for rework nodes." });
      return;
    }

    setIsSubmitting(true);
    try {
      if (isMasterAdmin) {
        // ADMIN: Direct transition to REWORK with archival
        const currentTasks = selectedOrder.routing || [];
        const reworkCount = selectedOrder.reworkCount || 0;
        const cycleLabel = reworkCount === 0 ? "Original Run" : `Rework #${reworkCount}`;
        
        const historyEntry: TaskHistoryEntry = {
          cycleLabel,
          archivedAt: new Date().toISOString(),
          approvedBy: currentUserNode?.name || 'Admin',
          reworkReason: reworkReason,
          tasks: currentTasks
        };

        updateDocumentNonBlocking(doc(db, 'orders', selectedOrder.id), {
          status: 'REWORK',
          reworkApprovalStatus: 'APPROVED',
          reworkApprovedBy: currentUserNode?.name,
          reworkApprovedAt: serverTimestamp(),
          reworkReason: reworkReason,
          reworkTargetDate: reworkTargetDate,
          reworkCount: (selectedOrder.reworkCount || 0) + 1,
          routing: [],
          progress: 0,
          taskHistory: arrayUnion(historyEntry),
          updatedAt: serverTimestamp()
        });

        logUserActivity(db, {
          userName: currentUserNode?.name,
          userRole: currentUserNode?.role,
          module: 'Work Orders',
          action: 'REWORK_REOPEN',
          recordId: selectedOrder.id,
          details: `Admin authorized direct rework: ${reworkReason}`,
          severity: 'WARNING'
        });

        toast({ title: "Rework Initialized", description: `Order #${selectedOrder.id} moved back to active production.` });
      } else {
        // USER: Request approval
        updateDocumentNonBlocking(doc(db, 'orders', selectedOrder.id), {
          reworkApprovalStatus: 'PENDING',
          reworkRequestedBy: currentUserNode?.name,
          reworkRequestedAt: serverTimestamp(),
          reworkReason: reworkReason,
          reworkTargetDate: reworkTargetDate,
          updatedAt: serverTimestamp()
        });

        toast({ title: "Rework Pending", description: "Rework request submitted for Admin approval." });
      }
      setIsReworkModalOpen(false);
      setSelectedOrder(null);
      setReworkReason('');
      setReworkTargetDate('');
    } finally {
      setIsSubmitting(false);
      erpRecoveryProtocol();
    }
  };

  const handleAdminDecision = async (order: Order, action: 'APPROVE' | 'REJECT', rejectionReason?: string) => {
    if (!isMasterAdmin) return;
    
    try {
      if (action === 'APPROVE') {
        const currentTasks = order.routing || [];
        const reworkCount = order.reworkCount || 0;
        const cycleLabel = reworkCount === 0 ? "Original Run" : `Rework #${reworkCount}`;
        
        const historyEntry: TaskHistoryEntry = {
          cycleLabel,
          archivedAt: new Date().toISOString(),
          approvedBy: currentUserNode?.name || 'Admin',
          reworkReason: order.reworkReason || 'Authorized by Admin',
          tasks: currentTasks
        };

        updateDocumentNonBlocking(doc(db, 'orders', order.id), {
          status: 'REWORK',
          reworkApprovalStatus: 'APPROVED',
          reworkApprovedBy: currentUserNode?.name,
          reworkApprovedAt: serverTimestamp(),
          reworkCount: (order.reworkCount || 0) + 1,
          routing: [],
          progress: 0,
          taskHistory: arrayUnion(historyEntry),
          updatedAt: serverTimestamp()
        });

        logUserActivity(db, {
          userName: currentUserNode?.name,
          userRole: currentUserNode?.role,
          module: 'Work Orders',
          action: 'REWORK_REOPEN',
          recordId: order.id,
          details: `Authorized rework for node: ${order.id}`,
          severity: 'WARNING'
        });

        toast({ title: "Rework Authorized" });
      } else {
        updateDocumentNonBlocking(doc(db, 'orders', order.id), {
          reworkApprovalStatus: 'REJECTED',
          rejectionReason: rejectionReason || 'Not detailed',
          updatedAt: serverTimestamp()
        });

        logUserActivity(db, {
          userName: currentUserNode?.name,
          userRole: currentUserNode?.role,
          module: 'Work Orders',
          action: 'REJECT',
          recordId: order.id,
          details: `Rejected rework for node: ${order.id}`,
          severity: 'WARNING'
        });

        toast({ variant: "destructive", title: "Rework Rejected" });
      }
    } finally {
      erpRecoveryProtocol();
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-1000">
      <header className="flex flex-col md:flex-row justify-between items-center gap-6 px-4 no-print">
        <div className="flex flex-col gap-1">
          <h2 className="text-3xl font-display font-black text-[#001F3D] uppercase tracking-tight">Completed Archive</h2>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.3em]">Historical Production Ledger</p>
        </div>
        <div className="relative group w-full md:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-300" />
          <Input 
            placeholder="Search archive..." 
            className="pl-10 h-10 bg-white border-slate-200 rounded-xl text-xs font-bold uppercase" 
            value={searchTerm} 
            onChange={(e) => setSearchTerm(e.target.value)} 
          />
        </div>
      </header>

      <Card className="overflow-hidden border-none shadow-2xl rounded-[2.5rem] bg-white">
        <div className="p-8 border-b bg-slate-50/50 flex items-center justify-between">
           <div className="flex items-center gap-3">
              <div className="p-2 bg-[#001F3D] rounded-lg text-white shadow-lg"><History className="h-4 w-4" /></div>
              <span className="text-[10px] font-bold text-[#001F3D] uppercase tracking-widest">Master Archive Matrix</span>
           </div>
           <Badge variant="outline" className="bg-white border-slate-200 text-slate-400 font-bold text-[9px] h-8 px-4 uppercase">
              {completedOrders.length} Terminal Nodes
           </Badge>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-white border-b border-slate-100">
              <TableRow>
                <TableHead className="font-bold text-[10px] uppercase text-slate-400 py-6 px-10">WO Node</TableHead>
                <TableHead className="font-bold text-[10px] uppercase text-slate-400">Customer Identity</TableHead>
                <TableHead className="font-bold text-[10px] uppercase text-slate-400">Invoice Reference</TableHead>
                <TableHead className="font-bold text-[10px] uppercase text-center w-32">Expense</TableHead>
                <TableHead className="font-bold text-[10px] uppercase text-center w-40">Completed Date</TableHead>
                <TableHead className="font-bold text-[10px] uppercase text-center w-40">Status</TableHead>
                <TableHead className="text-right px-10 w-20"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {completedOrders.map((order) => (
                <TableRow key={order.id} className="h-24 border-b border-slate-50 hover:bg-slate-50/30 transition-colors group">
                  <TableCell className="px-10 font-display font-bold text-sm text-primary uppercase">#{order.id}</TableCell>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="text-sm font-black text-[#001F3D] uppercase tracking-tight">{order.customer}</span>
                      <span className="text-[9px] text-slate-400 font-bold uppercase tracking-widest mt-1">Lead: {order.owner}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    {order.invoiceNumber ? (
                      <div className="flex items-center gap-2">
                        <FileText className="h-3 w-3 text-slate-300" />
                        <span className="text-[10px] font-code font-bold text-slate-600 uppercase">{order.invoiceNumber}</span>
                      </div>
                    ) : <span className="text-[9px] text-slate-300 italic uppercase">Manual Sync Required</span>}
                  </TableCell>
                  <TableCell className="text-center font-display font-bold text-xs">
                     ₹ {(orderExpensesMap[order.id] || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell className="text-center">
                    <span className="text-[10px] font-code font-bold text-slate-500 uppercase">
                      {order.completedAt ? (order.completedAt.toDate ? format(order.completedAt.toDate(), 'dd.MM.yyyy') : order.completedAt) : '---'}
                    </span>
                  </TableCell>
                  <TableCell className="text-center">
                    {order.reworkApprovalStatus === 'PENDING' ? (
                      <Badge className="bg-amber-50 text-amber-600 border-amber-200 px-4 py-1.5 rounded-full text-[8px] font-black uppercase tracking-widest animate-pulse">
                         REWORK PENDING
                      </Badge>
                    ) : (
                      <Badge className="bg-emerald-50 text-emerald-700 border-emerald-100 px-4 py-1.5 rounded-full text-[8px] font-black uppercase tracking-widest">
                         {order.status}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right pr-10">
                    <DropdownMenu modal={false} onOpenChange={(o) => !o && erpRecoveryProtocol()}>
                      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-9 w-9"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-64 p-1 border-slate-100 shadow-2xl rounded-none">
                        <DropdownMenuItem onSelect={() => onNavigateToOperations?.(order.id)} className="text-[10px] font-bold uppercase py-3 gap-3 cursor-pointer"><Eye className="h-4 w-4" /> VIEW EXECUTION</DropdownMenuItem>
                        {order.reworkApprovalStatus !== 'PENDING' && (
                          <DropdownMenuItem onSelect={() => { setSelectedOrder(order); setIsReworkModalOpen(true); }} className="text-[10px] font-bold uppercase py-3 gap-3 cursor-pointer text-amber-600"><RotateCcw className="h-4 w-4" /> REQUEST REWORK</DropdownMenuItem>
                        )}
                        {isMasterAdmin && order.reworkApprovalStatus === 'PENDING' && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onSelect={() => handleAdminDecision(order, 'APPROVE')} className="text-[10px] font-bold uppercase py-3 gap-3 cursor-pointer text-emerald-600"><CheckCircle2 className="h-4 w-4" /> AUTHORIZE REWORK</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => handleAdminDecision(order, 'REJECT')} className="text-[10px] font-bold uppercase py-3 gap-3 cursor-pointer text-red-600"><XCircle className="h-4 w-4" /> REJECT REQUEST</DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
              {completedOrders.length === 0 && (
                <TableRow><TableCell colSpan={7} className="h-96 text-center opacity-30 uppercase font-black text-xs tracking-widest">Archive Empty</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* REWORK REQUEST DIALOG */}
      <Dialog open={isReworkModalOpen} onOpenChange={(o) => { if (!o) { setIsReworkModalOpen(false); erpRecoveryProtocol(); } }}>
        <DialogContent className="max-w-xl bg-white border-none shadow-2xl rounded-none p-0 overflow-hidden">
           <DialogHeader className="p-10 bg-[#001F3D] text-white flex flex-row items-center gap-6">
              <div className="p-3 bg-white/10 rounded-2xl"><RotateCcw className="h-10 w-10 text-primary" /></div>
              <div>
                 <DialogTitle className="text-2xl font-display font-black uppercase tracking-tight">Rework Initiation Matrix</DialogTitle>
                 <DialogDescription className="text-white/40 font-bold uppercase text-[9px] tracking-widest mt-1">Order Node: #{selectedOrder?.id}</DialogDescription>
              </div>
           </DialogHeader>
           <div className="p-10 space-y-8">
              <div className="space-y-3">
                 <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Mandatory Technical Justification</Label>
                 <Textarea 
                   placeholder="Describe dimensional deviation or functional failure..." 
                   className="min-h-[150px] bg-slate-50 border-none rounded-none text-xs font-medium leading-relaxed" 
                   value={reworkReason} 
                   onChange={(e) => setReworkReason(e.target.value)} 
                 />
              </div>
              <div className="space-y-3">
                 <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Proposed Recovery Window (Delivery Date)</Label>
                 <DatePicker value={reworkTargetDate} onChange={setReworkTargetDate} className="h-14" />
              </div>
              <div className="p-6 bg-amber-50 border border-amber-100 flex items-start gap-4">
                 <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                 <p className="text-[10px] text-amber-700 font-bold uppercase leading-tight">Requesting rework will trigger an Admin Authorization protocol. The production thread will remain locked in Archive until approval.</p>
              </div>
              <div className="flex gap-4">
                 <Button variant="ghost" disabled={isSubmitting} className="flex-1 h-14 rounded-none font-black uppercase text-[10px]" onClick={() => setIsReworkModalOpen(false)}>Abort</Button>
                 <Button disabled={isSubmitting || !reworkReason.trim()} className="flex-1 bg-[#001F3D] text-white h-14 rounded-none font-black uppercase text-[10px] shadow-xl" onClick={handleRequestRework}>
                    {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : isMasterAdmin ? 'Finalize Rework' : 'Transmit Request'}
                 </Button>
              </div>
           </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

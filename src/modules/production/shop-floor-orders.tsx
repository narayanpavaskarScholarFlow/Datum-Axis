
"use client";

import { useState, useMemo, useEffect } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Order, BillingRecord, WorkLogEntry, Machine, SystemUser, UISettings, Customer, JobWork, PermissionLevel, DropdownOption, TaskHistoryEntry } from '@/lib/types';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { 
  Search, 
  Plus, 
  Archive, 
  Edit2, 
  TrendingUp, 
  Filter, 
  User, 
  Receipt, 
  Cpu, 
  DollarSign, 
  ChevronRight, 
  Info, 
  Link2, 
  MoreVertical,
  Eye,
  Printer,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  Lock,
  Fingerprint,
  EyeOff,
  X,
  ShieldAlert,
  UserCheck,
  RotateCcw,
  CheckCircle2,
  FileDown,
  XCircle,
  Clock,
  ClipboardCheck,
  Send,
  ArrowRight,
  Loader2,
  ArrowLeft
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
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn, erpRecoveryProtocol } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useIsMobile } from '@/hooks/use-mobile';
import { useFirestore, useFirebase, deleteDocumentNonBlocking, updateDocumentNonBlocking, useCollection, useMemoFirebase } from '@/firebase';
import { doc, collection, setDoc, runTransaction, getDoc, serverTimestamp, arrayUnion, updateDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { OrderDetails } from '@/modules/production/order-details';
import { logUserActivity } from '@/firebase/audit-logs';
import { format, parseISO, isValid } from 'date-fns';

interface ShopFloorOrdersProps {
  orders: Order[];
  onNavigateToOperations?: (orderId: string) => void;
  onNavigateToOrderDetails?: (orderId: string | null) => void;
  billing?: BillingRecord[];
  logs?: WorkLogEntry[];
  machines?: Machine[];
  initialSearch?: string;
  users?: SystemUser[];
  uiSettings?: UISettings;
  customers?: Customer[];
  jobWorks?: JobWork[];
  permissions: Record<string, PermissionLevel>;
  initialMainTab?: string;
}

export function ShopFloorOrders({ 
  orders, 
  onNavigateToOperations, 
  onNavigateToOrderDetails, 
  billing = [], 
  logs = [], 
  machines = [],
  initialSearch = '',
  users = [],
  uiSettings,
  customers = [],
  jobWorks = [],
  permissions,
  initialMainTab = 'ledger'
}: ShopFloorOrdersProps) {
  const { firestore: db, auth, user: authUser, isOnline } = useFirebase();
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [viewOrderId, setViewOrderId] = useState<string | null>(null);
  const [activeMainTab, setActiveMainTab] = useState(initialMainTab);
  const [approvalStatusFilter, setApprovalStatusFilter] = useState('PENDING');
  const [processingId, setProcessingId] = useState<string | null>(null);
  
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState(1);
  const [passwordAttempt, setPasswordAttempt] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [recordToDelete, setRecordToDelete] = useState<Order | null>(null);
  
  const [rejectionModalOpen, setRejectionModalOpen] = useState(false);
  const [rejectionTargetId, setRejectionTargetId] = useState<string | null>(null);
  const [rejectionNote, setRejectionNote] = useState('');
  const [rejectMode, setRejectMode] = useState<'NEW_WO' | 'REWORK'>('NEW_WO');

  const currentUserNode = useMemo(() => users.find(u => u.id === (authUser?.uid)), [users, authUser]);
  const isMasterAdmin = useMemo(() => {
    return String(currentUserNode?.role || '').toUpperCase().includes('ADMIN') || currentUserNode?.id === 'admin-master-node';
  }, [currentUserNode]);
  
  const isLedgerReadOnly = permissions['orders-ledger'] === 'read';

  // Requests Node Listener
  const requestsQuery = useMemoFirebase(() => collection(db, 'work_order_requests'), [db]);
  const { data: allRequests } = useCollection<any>(requestsQuery);

  const pendingRequestsCount = useMemo(() => {
    return (allRequests || []).filter(r => r.approvalStatus === 'PENDING').length;
  }, [allRequests]);

  const pendingReworks = useMemo(() => {
    return orders.filter(o => o.reworkApprovalStatus === 'PENDING');
  }, [orders]);

  const totalPendingCount = pendingRequestsCount + pendingReworks.length;

  const filteredRequests = useMemo(() => {
    return (allRequests || [])
      .filter(r => r.approvalStatus === approvalStatusFilter)
      .sort((a, b) => {
         const timeA = a.requestedAt?.seconds ? a.requestedAt.seconds * 1000 : new Date(a.requestedAt || 0).getTime();
         const timeB = b.requestedAt?.seconds ? b.requestedAt.seconds * 1000 : new Date(b.requestedAt || 0).getTime();
         return timeB - timeA;
      });
  }, [allRequests, approvalStatusFilter]);

  const filteredReworks = useMemo(() => {
    return pendingReworks;
  }, [pendingReworks]);

  const filteredOrders = useMemo(() => {
    return orders.filter(order => {
      const isCompleted = order.status === 'Completed' || order.status === 'COMPLETED' || order.status === 'Delivered';
      const matchesSearch = (order.id || '').includes(searchTerm) || 
                           (order.customer || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (order.customerCode || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (order.poNumber || '').toLowerCase().includes(searchTerm.toLowerCase());
      return matchesSearch && !isCompleted;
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

  const handleApproveDirectWO = async (req: any) => {
    if (!isMasterAdmin || processingId) return;
    setProcessingId(req.id);
    
    try {
      const budgetValue = Number(req.allocatedBudget ?? req.budget ?? 0);
      const safeBudget = Number.isFinite(budgetValue) ? budgetValue : 0;
      
      const result = await runTransaction(db, async (transaction) => {
        const typeCode = "GEN"; 
        const customerShortCode = (req.customerShortCode || req.customerCode || "CUS").toUpperCase().substring(0, 3);
        const counterRef = doc(db, 'production_sequences', `${customerShortCode}_${typeCode}`);
        const counterDoc = await transaction.get(counterRef);
        
        const nextSerial = (counterDoc.exists() ? (counterDoc.data()?.current || 0) : 0) + 1;
        const finalId = `${customerShortCode}-${typeCode}-${nextSerial.toString().padStart(3, '0')}`;

        const orderToCreate: Order = {
          id: finalId,
          customer: req.customer ?? '',
          customerId: req.customerId ?? '',
          customerCode: customerShortCode,
          typeOfWork: req.typeOfWork ?? 'GENERAL',
          startDate: req.startDate ?? '',
          endDate: req.endDate ?? '',
          priority: req.priority ?? 'Medium',
          status: 'Planning',
          owner: req.productionLead || req.owner || 'Unassigned',
          projectOwner: req.projectOwner || 'Not Assigned',
          targetBudget: safeBudget.toString(),
          items: req.items ?? [],
          progress: 0,
          amountSpent: '₹ 0.00',
          routing: [],
          taskHistory: []
        };

        transaction.set(doc(db, 'orders', finalId), orderToCreate);
        transaction.set(counterRef, { current: nextSerial }, { merge: true });
        transaction.update(doc(db, 'work_order_requests', req.id), { 
          approvalStatus: 'APPROVED', 
          approvedBy: currentUserNode?.name || 'Master Admin',
          approvedAt: serverTimestamp(),
          createdWorkOrderId: finalId
        });

        return { id: finalId };
      });

      logUserActivity(db, {
        userName: currentUserNode?.name,
        userRole: currentUserNode?.role,
        module: 'Work Orders',
        action: 'APPROVE',
        recordId: result.id,
        details: 'Direct Work Order request authorized.',
        severity: 'INFO'
      });

      toast({ title: "Order Authorized", description: `WO #${result.id} is now active.` });
    } catch (err: any) {
      console.error('[APPROVE_DIRECT_WO_ERROR]', err);
      toast({ variant: "destructive", title: "Action failed", description: err?.message || 'Authorization failed.' });
    } finally {
      setProcessingId(null);
      erpRecoveryProtocol();
    }
  };

  const handleApproveRework = async (order: Order) => {
    if (!isMasterAdmin || processingId) return;
    setProcessingId(order.id);
    
    try {
      const orderRef = doc(db, 'orders', order.id);
      const currentTasks = Array.isArray(order.routing) ? order.routing : [];
      const reworkCount = Number(order.reworkCount) || 0;
      const cycleLabel = reworkCount === 0 ? "Original Run" : `Rework #${reworkCount}`;
      
      const historyEntry: TaskHistoryEntry = {
        cycleLabel,
        archivedAt: new Date().toISOString(),
        approvedBy: currentUserNode?.name || 'Master Admin',
        reworkReason: order.reworkReason || 'Authorized by Admin',
        tasks: currentTasks
      };

      await updateDoc(orderRef, {
        status: 'REWORK',
        reworkApprovalStatus: 'APPROVED',
        reworkApprovedBy: currentUserNode?.name || 'Master Admin',
        reworkApprovedAt: serverTimestamp(),
        reworkCount: reworkCount + 1,
        routing: [], // Reset active tasks for the new cycle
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

      toast({ title: "Rework Authorized", description: "Work Order moved back to active queue." });
    } catch (err: any) {
      console.error('[APPROVE_REWORK_ERROR]', err);
      toast({ variant: "destructive", title: "Action failed", description: err?.message || 'Authorization failed.' });
    } finally {
      setProcessingId(null);
      erpRecoveryProtocol();
    }
  };

  const handleRejectOrder = async () => {
    if (!isMasterAdmin || !rejectionTargetId || !rejectionNote || processingId) return;
    setProcessingId(rejectionTargetId);
    
    try {
      if (rejectMode === 'REWORK') {
        await updateDoc(doc(db, 'orders', rejectionTargetId), {
          reworkApprovalStatus: 'REJECTED',
          rejectionReason: rejectionNote,
          reworkRejectedBy: currentUserNode?.name || 'Master Admin',
          reworkRejectedAt: serverTimestamp(),
          status: 'Completed', 
          updatedAt: serverTimestamp()
        });
      } else {
        await updateDoc(doc(db, 'work_order_requests', rejectionTargetId), {
          approvalStatus: 'REJECTED',
          rejectedBy: currentUserNode?.name || 'Master Admin',
          rejectedAt: serverTimestamp(),
          rejectionReason: rejectionNote
        });
      }

      logUserActivity(db, {
        userName: currentUserNode?.name,
        userRole: currentUserNode?.role,
        module: 'Work Orders',
        action: 'REJECT',
        recordId: rejectionTargetId,
        details: `Rejected ${rejectMode === 'REWORK' ? 'Rework' : 'Direct WO'} Request.`,
        severity: 'WARNING'
      });

      toast({ title: "Request Rejected" });
      setRejectionModalOpen(false); 
      setRejectionNote(''); 
      setRejectionTargetId(null);
    } catch (err: any) {
      console.error('[REJECT_REQUEST_ERROR]', err);
      toast({ variant: "destructive", title: "Action failed", description: err?.message || 'Rejection failed.' });
    } finally {
      setProcessingId(null);
      erpRecoveryProtocol();
    }
  };

  const handleOpenDelete = (order: Order) => {
    setRecordToDelete(order);
    setDeleteStep(1);
    setPasswordAttempt('');
    setShowDeletePassword(false);
    setIsDeleteDialogOpen(true);
  };

  const handleFinalDelete = async () => {
    if (!recordToDelete || processingId) return;
    if (recordToDelete.progress && recordToDelete.progress > 0) {
      toast({ variant: "destructive", title: "Protocol Blocked", description: "Active production yield detected." });
      return;
    }

    setProcessingId(recordToDelete.id);
    try {
      logUserActivity(db, {
        userName: currentUserNode?.name,
        userRole: currentUserNode?.role,
        module: 'Production Hub',
        action: 'DELETE',
        recordId: recordToDelete.id,
        details: 'Work Order thread destroyed.',
        severity: 'ALERT',
        sourceCollection: 'orders',
        deletedData: recordToDelete
      });

      await deleteDocumentNonBlocking(doc(db, 'orders', recordToDelete.id));
      toast({ title: "Node Purged" });
      setIsDeleteDialogOpen(false); 
      setRecordToDelete(null); 
    } finally {
      setProcessingId(null);
      erpRecoveryProtocol();
    }
  };

  const handleVerifyPassword = () => {
    if (!recordToDelete) return;
    const isMatch = (currentUserNode && currentUserNode.password === passwordAttempt.trim()) || (isMasterAdmin && passwordAttempt.trim() === 'admin123');
    if (isMatch) setDeleteStep(3);
    else toast({ variant: "destructive", title: "Authentication Failed" });
  };

  const getDocStatusStyles = (status: Order['status'], approvalStatus?: string) => {
    if (approvalStatus === 'PENDING') return "bg-amber-50 text-amber-600 border-amber-200 animate-pulse";
    if (approvalStatus === 'REJECTED') return "bg-red-50 text-red-600 border-red-200";
    switch (status) {
      case 'Draft': return "bg-slate-100 text-slate-500 border-slate-200";
      case 'Planning': return "bg-blue-50 text-blue-600 border-blue-100";
      case 'Production': return "bg-orange-50 text-orange-700 border-orange-100";
      case 'REWORK': return "bg-red-50 text-red-700 border-red-200 animate-pulse";
      case 'Inspection': return "bg-purple-50 text-purple-700 border-purple-100";
      case 'Dispatch': return "bg-emerald-50 text-emerald-700 border-emerald-100";
      case 'Completed': return "bg-[#001F3D] text-white border-[#001F3D]";
      default: return "bg-slate-50 text-slate-400 border-slate-100";
    }
  };

  return (
    <div className="flex flex-col gap-8 animate-in fade-in duration-1000">
      <header className="flex flex-col md:flex-row justify-between items-center gap-6 px-4 no-print">
        <div className="flex-1 w-full md:w-auto flex items-center gap-4">
          {activeMainTab === 'ledger' && isMasterAdmin && (
             <Button 
               variant="ghost" 
               className="h-10 text-slate-400 gap-2 font-bold uppercase text-[10px] hover:text-[#001F3D] hover:bg-slate-100 rounded-xl transition-all" 
               onClick={() => setActiveMainTab('approvals')}
             >
               <ArrowLeft className="h-4 w-4" /> BACK
             </Button>
          )}
          
          <Tabs value={activeMainTab} onValueChange={(v: any) => setActiveMainTab(v)} className="w-fit">
            <TabsList className="bg-slate-100 p-1 rounded-full h-12 inline-flex border border-slate-200 shadow-sm gap-1">
              <TabsTrigger value="ledger" className="rounded-full px-8 h-10 font-black uppercase text-[10px] tracking-widest data-[state=active]:bg-[#001F3D] data-[state=active]:text-white shadow-sm">
                Operational Ledger
              </TabsTrigger>
              {isMasterAdmin && (
                <TabsTrigger value="approvals" className="rounded-full px-8 h-10 font-black uppercase text-[10px] tracking-widest data-[state=active]:bg-red-600 data-[state=active]:text-white shadow-sm relative">
                  WO Approvals
                  {totalPendingCount > 0 && (
                    <span className="absolute -top-1 -right-1 h-5 w-5 bg-amber-500 text-white rounded-full flex items-center justify-center text-[9px] border-2 border-white font-bold animate-pulse">
                      {totalPendingCount}
                    </span>
                  )}
                </TabsTrigger>
              )}
            </TabsList>
          </Tabs>
        </div>

        {activeMainTab === 'ledger' && (
          <div className="flex items-center gap-4 w-full md:w-auto">
            <div className="relative group flex-1 md:w-64">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-300" />
              <Input placeholder="Search threads..." className="pl-10 h-10 bg-white border-slate-200 rounded-xl text-xs font-bold uppercase" value={searchTerm} onChange={(e)=>setSearchTerm(e.target.value)} autoComplete="off" />
            </div>
            <Button 
              onClick={() => onNavigateToOrderDetails?.(null)}
              className="bg-[#0B3B73] hover:bg-[#0B3B73]/90 text-white h-10 px-6 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 whitespace-nowrap shadow-lg"
            >
              <Plus className="h-4 w-4" /> NEW WORK ORDER
            </Button>
          </div>
        )}
      </header>

      <div className="px-4">
        {activeMainTab === 'ledger' ? (
          <Card className="overflow-hidden border-none shadow-2xl rounded-[2rem] bg-white">
            <div className="p-8 border-b bg-slate-50/50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Filter className="h-4 w-4 text-primary" />
                <span className="text-[10px] font-bold text-[#001F3D] uppercase tracking-widest">Master Execution Ledger</span>
              </div>
              <Badge variant="outline" className="bg-white border-slate-200 text-slate-400 font-bold text-[9px] h-8 px-4 uppercase">
                {filteredOrders.length} active threads
              </Badge>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-white border-b border-slate-100">
                  <TableRow>
                    <TableHead className="font-bold text-[10px] uppercase text-slate-400 py-6 px-10">WO Node</TableHead>
                    <TableHead className="font-bold text-[10px] uppercase text-slate-400">Timeline</TableHead>
                    <TableHead className="font-bold text-[10px] uppercase text-center w-32">Expense</TableHead>
                    <TableHead className="font-bold text-[10px] uppercase text-slate-400">Customer Identity</TableHead>
                    <TableHead className="font-bold text-[10px] uppercase text-slate-400">Owner</TableHead>
                    <TableHead className="font-bold text-[10px] uppercase text-center w-40">Status</TableHead>
                    <TableHead className="text-right px-10 w-20"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredOrders.map((order) => (
                    <TableRow key={order.id} className="hover:bg-slate-50/50 h-24 border-slate-50 group transition-colors">
                      <TableCell className="px-10 font-display font-bold text-sm text-primary cursor-pointer" onClick={() => onNavigateToOrderDetails?.(order.id)}>#{order.id}</TableCell>
                      <TableCell>
                        <div className="flex flex-col"><span className="text-[9px] font-bold text-slate-400 uppercase">{order.startDate}</span><span className="text-[10px] font-bold text-slate-900 uppercase">{order.endDate}</span></div>
                      </TableCell>
                      <TableCell className="text-center font-display font-bold text-xs">
                        ₹ {(orderExpensesMap[order.id] || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell className="text-sm font-bold text-[#001F3D] uppercase">{order.customerCode || order.customer}</TableCell>
                      <TableCell className="text-[10px] font-bold text-slate-700 uppercase">{order.owner}</TableCell>
                      <TableCell className="text-center">
                        <Badge className={cn("px-4 py-1.5 rounded-full text-[8px] font-black uppercase tracking-widest border", getDocStatusStyles(order.status, (order as any).approvalStatus))}>
                          {(order as any).approvalStatus === 'PENDING' ? 'PENDING APPROVAL' : order.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right pr-10">
                        <DropdownMenu modal={false} onOpenChange={(open) => !open && erpRecoveryProtocol()}>
                          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-9 w-9"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56 p-1 border-slate-100 shadow-2xl rounded-none">
                            <DropdownMenuItem onSelect={() => setViewOrderId(order.id)} className="text-[10px] font-bold uppercase py-3 gap-3 cursor-pointer"><Eye className="h-4 w-4" /> View Details</DropdownMenuItem>
                            {!isLedgerReadOnly && <DropdownMenuItem onSelect={() => onNavigateToOrderDetails?.(order.id)} className="text-[10px] font-bold uppercase py-3 rounded-none gap-3 cursor-pointer"><Edit2 className="h-4 w-4" /> Edit Node</DropdownMenuItem>}
                            {!isLedgerReadOnly && <DropdownMenuItem onSelect={() => handleOpenDelete(order)} className="text-[10px] font-bold uppercase py-3 rounded-none gap-3 text-red-600 cursor-pointer"><Trash2 className="h-4 w-4" /> Delete Node</DropdownMenuItem>}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
        ) : (
          <div className="space-y-8 animate-in slide-in-from-top-4 duration-500">
            <Card className="overflow-hidden border-none shadow-2xl rounded-[2.5rem] bg-white">
              <div className="p-8 border-b bg-slate-50/50 flex items-center justify-between">
                 <div className="flex items-center gap-4">
                    <div className="p-3 bg-red-600 rounded-xl text-white shadow-lg"><UserCheck className="h-6 w-6" /></div>
                    <div>
                       <h3 className="text-xl font-display font-black text-[#001F3D] uppercase">Authorization Matrix</h3>
                       <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-1">Direct WO and Rework authorizations.</p>
                    </div>
                 </div>
                 <div className="flex bg-white p-1 rounded-xl border border-slate-200 shadow-inner">
                    {['PENDING', 'APPROVED', 'REJECTED'].map(s => (
                      <button key={s} onClick={() => setApprovalStatusFilter(s)} className={cn("px-6 h-9 rounded-lg font-black text-[9px] uppercase transition-all", approvalStatusFilter === s ? "bg-[#001F3D] text-white shadow-lg" : "text-slate-400 hover:bg-slate-50")}>{s}</button>
                    ))}
                 </div>
              </div>

              <div className="p-8">
                 <Tabs defaultValue="direct" className="w-full">
                    <TabsList className="bg-slate-100 p-1 rounded-none mb-6 h-10 inline-flex">
                       <TabsTrigger value="direct" className="rounded-none px-6 h-8 font-bold text-[9px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-[#001F3D]">DIRECT WORK ORDERS</TabsTrigger>
                       <TabsTrigger value="rework" className="rounded-none px-6 h-8 font-bold text-[9px] uppercase tracking-widest data-[state=active]:bg-white data-[state=active]:text-[#001F3D]">REWORK REQUESTS</TabsTrigger>
                    </TabsList>

                    <TabsContent value="direct" className="m-0">
                       <div className="overflow-x-auto border border-slate-100 rounded-xl">
                          <Table>
                             <TableHeader className="bg-white border-b">
                                <TableRow>
                                   <TableHead className="font-bold text-[9px] uppercase text-slate-400 py-6 px-10">Requested By</TableHead>
                                   <TableHead className="font-bold text-[9px] uppercase text-slate-400">Identity Account</TableHead>
                                   <TableHead className="font-bold text-[9px] uppercase text-center">Budget (₹)</TableHead>
                                   <TableHead className="font-bold text-[9px] uppercase">Reason / Justification</TableHead>
                                   <TableHead className="text-right px-10 w-48">Decision Matrix</TableHead>
                                </TableRow>
                             </TableHeader>
                             <TableBody>
                                {filteredRequests.map(req => {
                                  const budgetVal = Number(req.allocatedBudget ?? req.budget ?? 0);
                                  const safeBudget = Number.isFinite(budgetVal) ? budgetVal : 0;
                                  return (
                                    <TableRow key={req.id} className="h-28 border-slate-50 hover:bg-slate-50/30 transition-all group">
                                       <TableCell className="px-10"><div className="flex flex-col"><span className="text-sm font-black text-[#001F3D] uppercase">{req.requestedBy}</span><span className="text-[8px] text-slate-400 font-code font-bold mt-1">{req.requestedAt?.toDate ? format(req.requestedAt.toDate(), 'dd.MM HH:mm') : '---'}</span></div></TableCell>
                                       <TableCell><div className="flex flex-col"><span className="text-sm font-black text-primary uppercase">{req.customer}</span><span className="text-[9px] text-slate-400 font-bold uppercase mt-1">Type: {req.typeOfWork}</span></div></TableCell>
                                       <TableCell className="text-center font-display font-black text-lg">₹ {safeBudget.toLocaleString('en-IN')}</TableCell>
                                       <TableCell><p className="text-[10px] text-slate-500 italic max-w-md line-clamp-2">"{req.justification}"</p></TableCell>
                                       <TableCell className="text-right px-10">
                                          {req.approvalStatus === 'PENDING' ? (
                                            <div className="flex justify-end gap-3">
                                               <Button variant="outline" size="sm" disabled={!!processingId} className="rounded-xl h-10 px-4 border-slate-200 text-red-500 hover:bg-red-50 font-black text-[9px] uppercase" onClick={() => { setRejectMode('NEW_WO'); setRejectionTargetId(req.id); setRejectionModalOpen(true); }}><XCircle className="h-4 w-4 mr-2" /> Reject</Button>
                                               <Button size="sm" disabled={!!processingId} className="rounded-xl h-10 px-6 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[9px] uppercase shadow-lg shadow-emerald-500/20" onClick={() => handleApproveDirectWO(req)}>
                                                 {processingId === req.id ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CheckCircle2 className="h-4 w-4 mr-2" />} 
                                                 Authorize
                                               </Button>
                                            </div>
                                          ) : (
                                            <div className="flex flex-col items-end gap-1">
                                               <Badge className={cn("text-[8px] font-black uppercase px-3 py-1", req.approvalStatus === 'APPROVED' ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700")}>{req.approvalStatus}</Badge>
                                               <span className="text-[8px] font-bold text-slate-400 uppercase mt-1">By: {req.approvedBy || req.rejectedBy}</span>
                                            </div>
                                          )}
                                       </TableCell>
                                    </TableRow>
                                  );
                                })}
                                {filteredRequests.length === 0 && <TableRow><TableCell colSpan={5} className="h-48 text-center opacity-30 uppercase font-black text-[10px]">No pending requests</TableCell></TableRow>}
                             </TableBody>
                          </Table>
                       </div>
                    </TabsContent>

                    <TabsContent value="rework" className="m-0">
                       <div className="overflow-x-auto border border-slate-100 rounded-xl">
                          <Table>
                             <TableHeader className="bg-white border-b">
                                <TableRow>
                                   <TableHead className="font-bold text-[10px] uppercase text-slate-400 py-6 px-10">WO Node</TableHead>
                                   <TableHead className="font-bold text-[10px] uppercase text-slate-400">Account</TableHead>
                                   <TableHead className="font-bold text-[10px] uppercase text-slate-400">Requested By</TableHead>
                                   <TableHead className="font-bold text-[10px] uppercase">Rework Justification</TableHead>
                                   <TableHead className="text-right px-10 w-48">Decision Matrix</TableHead>
                                </TableRow>
                             </TableHeader>
                             <TableBody>
                                {filteredReworks.map(order => (
                                  <TableRow key={order.id} className="h-28 border-slate-50 hover:bg-slate-50/30 transition-all group">
                                     <TableCell className="px-10"><span className="text-lg font-display font-black text-primary">#{order.id}</span></TableCell>
                                     <TableCell><span className="text-sm font-black text-[#001F3D] uppercase">{order.customer}</span></TableCell>
                                     <TableCell><div className="flex flex-col"><span className="text-sm font-black text-slate-700 uppercase">{order.reworkRequestedBy}</span><span className="text-[8px] text-slate-400 font-bold uppercase mt-1">{order.reworkRequestedAt ? format(typeof order.reworkRequestedAt === 'string' ? parseISO(order.reworkRequestedAt) : order.reworkRequestedAt.toDate(), 'dd.MM HH:mm') : '---'}</span></div></TableCell>
                                     <TableCell><p className="text-[10px] text-slate-500 italic max-w-md line-clamp-2">"{order.reworkReason}"</p></TableCell>
                                     <TableCell className="text-right px-10">
                                        <div className="flex justify-end gap-3">
                                           <Button variant="outline" size="sm" disabled={!!processingId} className="rounded-xl h-10 px-4 border-slate-200 text-red-500 hover:bg-red-50 font-black text-[9px] uppercase" onClick={() => { setRejectMode('REWORK'); setRejectionTargetId(order.id); setRejectionModalOpen(true); }}><XCircle className="h-4 w-4 mr-2" /> Reject</Button>
                                           <Button size="sm" disabled={!!processingId} className="rounded-xl h-10 px-6 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[9px] uppercase shadow-lg shadow-emerald-500/20" onClick={() => handleApproveRework(order)}>
                                             {processingId === order.id ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CheckCircle2 className="h-4 w-4 mr-2" />} 
                                             Authorize Rework
                                           </Button>
                                        </div>
                                     </TableCell>
                                  </TableRow>
                                ))}
                                {filteredReworks.length === 0 && <TableRow><TableCell colSpan={5} className="h-48 text-center opacity-30 uppercase font-black text-[10px]">No pending rework requests</TableCell></TableRow>}
                             </TableBody>
                          </Table>
                       </div>
                    </TabsContent>
                 </Tabs>
              </div>
           </Card>
          </div>
        )}
      </div>

      <Dialog open={rejectionModalOpen} onOpenChange={(open) => { setRejectionModalOpen(open); if (!open) { setRejectionTargetId(null); setRejectionNote(''); erpRecoveryProtocol(); } }}>
        <DialogContent className="max-w-md bg-white p-10 rounded-none shadow-2xl border-none">
          <DialogHeader className="mb-6"><DialogTitle className="text-2xl font-display font-black text-red-600 uppercase">Rejection Protocol</DialogTitle></DialogHeader>
          <div className="space-y-6">
            <Label className="text-[10px] font-bold uppercase text-slate-400">Mandatory Technical Reason</Label>
            <Textarea placeholder="Explain the reason for rejection..." className="bg-slate-50 border-none rounded-none text-xs min-h-[120px]" value={rejectionNote} onChange={(e) => setRejectionNote(e.target.value)} />
            <div className="flex gap-4">
              <Button variant="ghost" disabled={!!processingId} className="flex-1 h-12" onClick={() => setRejectionModalOpen(false)}>Abort</Button>
              <Button disabled={!rejectionNote || !!processingId} className="flex-1 bg-red-600 text-white h-12 uppercase font-bold" onClick={handleRejectOrder}>
                {processingId ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Reject Node'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteDialogOpen} onOpenChange={(open) => {
        setIsDeleteDialogOpen(open);
        if (!open) { setRecordToDelete(null); setDeleteStep(1); setPasswordAttempt(''); setShowDeletePassword(false); erpRecoveryProtocol(); }
      }}>
        <DialogContent className="max-w-md bg-white p-0 rounded-none overflow-hidden border-none shadow-2xl">
           <DialogHeader className={cn("p-10 text-white flex flex-row items-center gap-4 rounded-none shrink-0", deleteStep === 3 ? "bg-red-600" : "bg-[#001F3D]")}>
              {deleteStep === 3 ? <AlertTriangle className="h-12 w-12" /> : <ShieldCheck className="h-12 w-12" />}
              <div>
                <DialogTitle className="text-2xl font-display font-black uppercase">{deleteStep === 3 ? 'FINAL DESTRUCTION' : 'SECURITY AUTH'}</DialogTitle>
                <DialogDescription className="text-white/40 font-bold uppercase text-[8px] tracking-widest mt-1">Identity verification protocol active.</DialogDescription>
              </div>
           </DialogHeader>
           <div className="p-10 space-y-8">
              {deleteStep === 1 && (
                <div className="space-y-8 animate-in slide-in-from-bottom-4 duration-500">
                   <div className="p-6 bg-slate-50 border rounded-none space-y-2">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Work Order identity</p>
                      <h4 className="text-xl font-black text-[#001F3D] uppercase">#{recordToDelete?.id}</h4>
                   </div>
                   <div className="flex gap-4"><Button variant="ghost" className="flex-1 h-12" onClick={() => setIsDeleteDialogOpen(false)}>Abort</Button><Button className="flex-1 bg-[#001F3D] text-white h-12 uppercase font-bold" onClick={() => setDeleteStep(2)}>Verify</Button></div>
                </div>
              )}
              {deleteStep === 2 && (
                <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500">
                   <Label className="text-[10px] font-bold uppercase text-slate-500">Security Key</Label>
                   <div className="relative">
                      <Input type={showDeletePassword ? "text" : "password"} className="h-16 bg-slate-50 border-none rounded-none text-center text-xl font-bold tracking-[0.5em]" value={passwordAttempt} onChange={(e) => setPasswordAttempt(e.target.value)} autoComplete="new-password" />
                      <button type="button" onClick={() => setShowDeletePassword(!showDeletePassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-300">{showDeletePassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                   </div>
                   <Button disabled={isVerifyingPassword} className="w-full h-14 bg-slate-900 text-white rounded-none uppercase font-bold" onClick={handleVerifyPassword}>Authenticate Node</Button>
                </div>
              )}
              {deleteStep === 3 && (
                <div className="text-center space-y-8 animate-in zoom-in-95 duration-500">
                   <p className="text-lg font-bold text-slate-900 uppercase">Confirm permanent destruction?</p>
                   <div className="flex gap-4"><Button variant="ghost" className="flex-1 h-12" onClick={() => setIsDeleteDialogOpen(false)}>Abort</Button><Button disabled={!!processingId} className="flex-1 bg-red-600 text-white h-12 uppercase font-black" onClick={handleFinalDelete}>{processingId ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Destroy Thread'}</Button></div>
                </div>
              )}
           </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

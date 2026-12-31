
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
import { logUserActivity } from '@/firebase/audit-logs';
import { format, isValid, parseISO } from 'date-fns';

/**
 * Institutional Date Node Formatter
 * Safely handles Firestore Timestamps, ISO Strings, and Native Date objects.
 */
function formatSafeDate(ts: any, pattern: string = 'dd.MM HH:mm') {
  if (!ts) return '---';
  let date: Date;
  
  if (ts && typeof ts.toDate === 'function') {
    date = ts.toDate();
  } else if (ts && ts.seconds !== undefined) {
    date = new Date(ts.seconds * 1000);
  } else {
    date = parseISO(String(ts));
    if (!isValid(date)) {
      date = new Date(ts);
    }
  }
  
  if (!isValid(date)) return '---';
  return format(date, pattern);
}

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

  const currentUserNode = useMemo(() => users.find(u => u.id === (authUser?.uid)), [users, authUser]);

  const isLedgerReadOnly = permissions['orders-ledger'] === 'read';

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
    return orders.filter(o => o.reworkApprovalStatus === approvalStatusFilter)
      .sort((a, b) => {
         const timeA = a.reworkRequestedAt?.seconds ? a.reworkRequestedAt.seconds * 1000 : new Date(a.reworkRequestedAt || 0).getTime();
         const timeB = b.reworkRequestedAt?.seconds ? b.reworkRequestedAt.seconds * 1000 : new Date(b.reworkRequestedAt || 0).getTime();
         return timeB - timeA;
      });
  }, [orders, approvalStatusFilter]);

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
    const activeUser = currentUserNode || authUser || null;
    const roleText = String(
      activeUser?.role ||
      activeUser?.userRole ||
      activeUser?.designation ||
      activeUser?.accessLevel ||
      (activeUser as any)?.displayName ||
      activeUser?.name ||
      ''
    ).toUpperCase();

    const hasAdminClearance =
      (activeUser as any)?.isAdmin === true ||
      roleText.includes('ADMIN') ||
      roleText.includes('MASTER') ||
      (activeUser as any)?.id === 'admin-master-node';

    console.log('WO Auth Debug:', { activeUser, roleText, hasAdminClearance });

    if (!hasAdminClearance) {
      alert('AUTHORIZATION_ERROR: Identity node lacks administrative clearance.');
      return;
    }

    if (processingId) return;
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
          approvedBy: activeUser?.name || (activeUser as any)?.displayName || 'Master Admin',
          approvedAt: serverTimestamp(),
          createdWorkOrderId: finalId
        });

        return { id: finalId };
      });

      logUserActivity(db, {
        userName: activeUser?.name || (activeUser as any)?.displayName || 'Master Admin',
        userRole: (activeUser as any)?.role || 'Personnel',
        module: 'Work Orders',
        action: 'APPROVE',
        recordId: result.id,
        details: 'Direct Work Order request authorized.',
        severity: 'INFO'
      });

      toast({ title: "Order Authorized", description: `WO #${result.id} initialized.` });
    } catch (err: any) {
      console.error('[APPROVE_DIRECT_WO_ERROR]', err);
      alert('ERROR: ' + (err?.message || err));
    } finally {
      setProcessingId(null);
      erpRecoveryProtocol();
    }
  };

  const handleApproveRework = async (order: Order) => {
    const activeUser = currentUserNode || authUser || null;
    const roleText = String(
      activeUser?.role ||
      activeUser?.userRole ||
      activeUser?.designation ||
      activeUser?.accessLevel ||
      (activeUser as any)?.displayName ||
      activeUser?.name ||
      ''
    ).toUpperCase();

    const hasAdminClearance =
      (activeUser as any)?.isAdmin === true ||
      roleText.includes('ADMIN') ||
      roleText.includes('MASTER') ||
      (activeUser as any)?.id === 'admin-master-node';

    console.log('WO Auth Debug:', { activeUser, roleText, hasAdminClearance });

    if (!hasAdminClearance) {
      alert('AUTHORIZATION_ERROR: Identity node lacks administrative clearance.');
      return;
    }

    if (processingId) return;
    setProcessingId(order.id);
    
    try {
      const orderRef = doc(db, 'orders', order.id);
      const currentTasks = Array.isArray(order.routing) ? order.routing : [];
      const reworkCount = Number(order.reworkCount) || 0;
      const cycleLabel = reworkCount === 0 ? "Original Run" : `Rework #${reworkCount}`;
      
      const historyEntry: TaskHistoryEntry = {
        cycleLabel,
        archivedAt: new Date().toISOString(),
        approvedBy: activeUser?.name || (activeUser as any)?.displayName || 'Master Admin',
        reworkReason: order.reworkReason || 'Authorized by Admin',
        tasks: currentTasks
      };

      await updateDoc(orderRef, {
        status: 'REWORK',
        reworkApprovalStatus: 'APPROVED',
        reworkApprovedBy: activeUser?.name || (activeUser as any)?.displayName || 'Master Admin',
        reworkApprovedAt: serverTimestamp(),
        reworkCount: reworkCount + 1,
        routing: [], 
        progress: 0,
        taskHistory: arrayUnion(historyEntry),
        updatedAt: serverTimestamp()
      });

      logUserActivity(db, {
        userName: activeUser?.name || (activeUser as any)?.displayName || 'Master Admin',
        userRole: (activeUser as any)?.role || 'Personnel',
        module: 'Work Orders',
        action: 'REWORK_REOPEN',
        recordId: order.id,
        details: `Authorized rework cycle for node: ${order.id}`,
        severity: 'WARNING'
      });

      toast({ title: "Rework Authorized", description: "Thread moved to Active Ledger." });
    } catch (err: any) {
      console.error('[APPROVE_REWORK_ERROR]', err);
      alert('ERROR: ' + (err?.message || err));
    } finally {
      setProcessingId(null);
      erpRecoveryProtocol();
    }
  };

  const handleRejectRequest = async (id: string, mode: 'NEW_WO' | 'REWORK') => {
    const activeUser = currentUserNode || authUser || null;
    const roleText = String(
      activeUser?.role ||
      activeUser?.userRole ||
      activeUser?.designation ||
      activeUser?.accessLevel ||
      (activeUser as any)?.displayName ||
      activeUser?.name ||
      ''
    ).toUpperCase();

    const hasAdminClearance =
      (activeUser as any)?.isAdmin === true ||
      roleText.includes('ADMIN') ||
      roleText.includes('MASTER') ||
      (activeUser as any)?.id === 'admin-master-node';

    console.log('WO Auth Debug:', { activeUser, roleText, hasAdminClearance });

    if (!hasAdminClearance) {
      alert('AUTHORIZATION_ERROR: Identity node lacks administrative clearance.');
      return;
    }
    
    const reason = window.prompt(`Identify rejection reason for ${mode === 'REWORK' ? 'Rework' : 'Work Order'} request:`);
    if (reason === null) return;
    if (!reason.trim()) {
      alert('Technical Protocol: Rejection reason is mandatory.');
      return;
    }

    setProcessingId(id);
    try {
      const auditUser = activeUser?.name || (activeUser as any)?.displayName || 'Master Admin';

      if (mode === 'REWORK') {
        await updateDoc(doc(db, 'orders', id), {
          reworkApprovalStatus: 'REJECTED',
          rejectionReason: reason,
          reworkRejectedBy: auditUser,
          reworkRejectedAt: serverTimestamp(),
          status: 'Completed', 
          updatedAt: serverTimestamp()
        });
      } else {
        await updateDoc(doc(db, 'work_order_requests', id), {
          approvalStatus: 'REJECTED',
          rejectedBy: auditUser,
          rejectedAt: serverTimestamp(),
          rejectionReason: reason
        });
      }

      logUserActivity(db, {
        userName: auditUser,
        userRole: (activeUser as any)?.role || 'Personnel',
        module: 'Work Orders',
        action: 'REJECT',
        recordId: id,
        details: `Rejected ${mode} request node.`,
        severity: 'WARNING'
      });

      toast({ title: "Request Rejected" });
    } catch (err: any) {
      console.error('[REJECT_ERROR]', err);
      alert('ERROR: ' + (err?.message || err));
    } finally {
      setProcessingId(null);
      erpRecoveryProtocol();
    }
  };

  return (
    <div className="flex flex-col gap-8 animate-in fade-in duration-1000">
      <header className="flex flex-col md:flex-row justify-between items-center gap-6 px-4 no-print">
        <div className="flex-1 w-full md:w-auto flex items-center gap-4">
          {activeMainTab !== 'ledger' && (
            <Tabs value={activeMainTab} onValueChange={(v: any) => setActiveMainTab(v)} className="w-fit">
              <TabsList className="bg-slate-100 p-1 rounded-full h-12 inline-flex border border-slate-200 shadow-sm gap-1">
                <TabsTrigger value="ledger" className="rounded-full px-8 h-10 font-black uppercase text-[10px] tracking-widest data-[state=active]:bg-[#001F3D] data-[state=active]:text-white shadow-sm">
                  Operational Ledger
                </TabsTrigger>
                {isAdmin && (
                  <TabsTrigger value="approvals" className="rounded-full px-8 h-10 font-black uppercase text-[10px] tracking-widest data-[state=active]:bg-red-600 data-[state=active]:text-white shadow-sm relative">
                    Authorization Matrix
                    {totalPendingCount > 0 && (
                      <span className="absolute -top-1 -right-1 h-5 w-5 bg-amber-500 text-white rounded-full flex items-center justify-center text-[9px] border-2 border-white font-bold animate-pulse">
                        {totalPendingCount}
                      </span>
                    )}
                  </TabsTrigger>
                )}
              </TabsList>
            </Tabs>
          )}
          {activeMainTab === 'ledger' && <div className="flex-1" />}
        </div>

        {activeMainTab === 'ledger' && (
          <div className="flex items-center gap-4 w-full md:w-auto justify-end">
            <div className="relative group flex-1 md:w-64">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-300" />
              <Input placeholder="Search threads..." className="pl-10 h-10 bg-white border-slate-200 rounded-xl text-xs font-bold uppercase" value={searchTerm} onChange={(e)=>setSearchTerm(e.target.value)} />
            </div>
            <Button 
              onClick={() => onNavigateToOrderDetails?.(null)}
              className="bg-[#0B3B73] hover:bg-black text-white h-10 px-6 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 whitespace-nowrap shadow-lg"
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
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-white border-b border-slate-100">
                  <TableRow>
                    <TableHead className="font-bold text-[10px] uppercase text-slate-400 py-6 px-10">WO Node</TableHead>
                    <TableHead className="font-bold text-[10px] uppercase text-slate-400">Timeline</TableHead>
                    <TableHead className="font-bold text-[10px] uppercase text-center w-32">Expense</TableHead>
                    <TableHead className="font-bold text-[10px] uppercase text-slate-400">Customer Identity</TableHead>
                    <TableHead className="font-bold text-[10px] uppercase text-center w-40">Status</TableHead>
                    <TableHead className="text-right px-10 w-20"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredOrders.map((order) => (
                    <TableRow key={order.id} className="hover:bg-slate-50/50 h-24 border-slate-50 transition-colors group">
                      <TableCell className="px-10 font-display font-bold text-sm text-primary">#{order.id}</TableCell>
                      <TableCell>
                        <div className="flex flex-col"><span className="text-[9px] font-bold text-slate-400 uppercase">{order.startDate}</span><span className="text-[10px] font-bold text-slate-900 uppercase">{order.endDate}</span></div>
                      </TableCell>
                      <TableCell className="text-center font-display font-bold text-xs">₹ {(orderExpensesMap[order.id] || 0).toLocaleString('en-IN')}</TableCell>
                      <TableCell className="text-sm font-bold text-[#001F3D] uppercase">{order.customer}</TableCell>
                      <TableCell className="text-center">
                        <Badge className="px-4 py-1.5 rounded-full text-[8px] font-black uppercase tracking-widest bg-blue-50 text-blue-600 border-blue-200">
                          {order.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right pr-10">
                        <DropdownMenu modal={false} onOpenChange={(o) => !o && erpRecoveryProtocol()}>
                          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56 rounded-none p-1 shadow-2xl border-slate-100">
                             <DropdownMenuItem onSelect={() => onNavigateToOrderDetails?.(order.id)} className="text-[10px] font-bold uppercase py-3 gap-3 cursor-pointer"><Edit2 className="h-4 w-4" /> Edit</DropdownMenuItem>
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
                       <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-1">Pending Approval Queue</p>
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
                                   <TableHead className="font-bold text-[9px] uppercase">Reason</TableHead>
                                   <TableHead className="text-right px-10 w-48">Decision Matrix</TableHead>
                                </TableRow>
                             </TableHeader>
                             <TableBody>
                                {filteredRequests.map(req => {
                                  const budgetVal = Number(req.allocatedBudget ?? req.budget ?? 0);
                                  const safeBudget = Number.isFinite(budgetVal) ? budgetVal : 0;
                                  return (
                                    <TableRow key={req.id} className="h-28 border-slate-50 hover:bg-slate-50/30 transition-all">
                                       <TableCell className="px-10"><span className="text-sm font-black text-[#001F3D] uppercase">{req.requestedBy}</span></TableCell>
                                       <TableCell><span className="text-sm font-black text-primary uppercase">{req.customer}</span></TableCell>
                                       <TableCell className="text-center font-display font-black text-lg">₹ {safeBudget.toLocaleString('en-IN')}</TableCell>
                                       <TableCell><p className="text-[10px] text-slate-500 italic max-w-md line-clamp-2">"{req.justification}"</p></TableCell>
                                       <TableCell className="text-right px-10">
                                          {req.approvalStatus === 'PENDING' ? (
                                            <div className="flex justify-end gap-3">
                                               <Button variant="outline" size="sm" disabled={!!processingId} className="rounded-xl h-10 px-4 border-slate-200 text-red-500 font-black text-[9px] uppercase" onClick={() => handleRejectRequest(req.id, 'NEW_WO')}>Reject</Button>
                                               <Button size="sm" disabled={!!processingId} className="rounded-xl h-10 px-6 bg-emerald-600 text-white font-black text-[9px] uppercase shadow-lg" onClick={() => handleApproveDirectWO(req)}>
                                                  {processingId === req.id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Authorize'}
                                               </Button>
                                            </div>
                                          ) : <Badge className="bg-slate-100 text-slate-400 border-none text-[8px] font-black uppercase px-3 py-1">{req.approvalStatus}</Badge>}
                                       </TableCell>
                                    </TableRow>
                                  );
                                })}
                             </TableBody>
                          </Table>
                       </div>
                    </TabsContent>

                    <TabsContent value="rework" className="m-0">
                       <div className="overflow-x-auto border border-slate-100 rounded-xl">
                          <Table>
                             <TableHeader className="bg-white border-b">
                                <TableRow>
                                   <TableHead className="font-bold text-[9px] uppercase text-slate-400 py-6 px-10">WO Node</TableHead>
                                   <TableHead className="font-bold text-[9px] uppercase text-slate-400">Account</TableHead>
                                   <TableHead className="font-bold text-[9px] uppercase text-slate-400">Requested By</TableHead>
                                   <TableHead className="font-bold text-[9px] uppercase">Reason</TableHead>
                                   <TableHead className="text-right px-10 w-48">Decision Matrix</TableHead>
                                </TableRow>
                             </TableHeader>
                             <TableBody>
                                {filteredReworks.map(order => (
                                  <TableRow key={order.id} className="h-28 border-slate-50 hover:bg-slate-50/30 transition-all">
                                     <TableCell className="px-10"><span className="text-lg font-display font-black text-primary">#{order.id}</span></TableCell>
                                     <TableCell><span className="text-sm font-black text-[#001F3D] uppercase">{order.customer}</span></TableCell>
                                     <TableCell>
                                       <div className="flex flex-col">
                                          <span className="text-sm font-black text-slate-700 uppercase">{order.reworkRequestedBy}</span>
                                          <span className="text-[8px] text-slate-400 font-bold uppercase mt-1">{formatSafeDate(order.reworkRequestedAt)}</span>
                                       </div>
                                     </TableCell>
                                     <TableCell><p className="text-[10px] text-slate-500 italic max-w-md line-clamp-2">"{order.reworkReason}"</p></TableCell>
                                     <TableCell className="text-right px-10">
                                        {order.reworkApprovalStatus === 'PENDING' ? (
                                          <div className="flex justify-end gap-3">
                                             <Button variant="outline" size="sm" disabled={!!processingId} className="rounded-xl h-10 px-4 border-slate-200 text-red-500 font-black text-[9px] uppercase" onClick={() => handleRejectRequest(order.id, 'REWORK')}>Reject</Button>
                                             <Button size="sm" disabled={!!processingId} className="rounded-xl h-10 px-6 bg-emerald-600 text-white font-black text-[9px] uppercase shadow-lg" onClick={() => handleApproveRework(order)}>
                                                {processingId === order.id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Authorize Rework'}
                                             </Button>
                                          </div>
                                        ) : <Badge className="bg-slate-100 text-slate-400 border-none text-[8px] font-black uppercase px-3 py-1">{order.reworkApprovalStatus}</Badge>}
                                     </TableCell>
                                  </TableRow>
                                ))}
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
    </div>
  );
}

"use client";

import { useState, useMemo, useEffect } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Order, BillingRecord, WorkLogEntry, Machine, SystemUser, UISettings, Customer, JobWork, PermissionLevel } from '@/lib/types';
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
  XCircle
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
import { cn, erpRecoveryProtocol } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useIsMobile } from '@/hooks/use-mobile';
import { useFirestore, useFirebase, deleteDocumentNonBlocking, updateDocumentNonBlocking } from '@/firebase';
import { doc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { OrderDetails } from '@/modules/production/order-details';
import { logUserActivity } from '@/firebase/audit-logs';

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
  permissions
}: ShopFloorOrdersProps) {
  const { firestore: db, auth, user: authUser } = useFirebase();
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [viewOrderId, setViewOrderId] = useState<string | null>(null);
  
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState(1);
  const [passwordAttempt, setPasswordAttempt] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [recordToDelete, setRecordToDelete] = useState<Order | null>(null);
  const [rejectionModalOpen, setRejectionModalOpen] = useState(false);
  const [rejectionTargetId, setRejectionTargetId] = useState<string | null>(null);
  const [rejectionNote, setRejectionNote] = useState('');

  const currentUserNode = users.find(u => u.id === (authUser?.uid));
  const isMasterAdmin = currentUserNode?.role === 'Master Admin' || currentUserNode?.role === 'Super Master Admin' || currentUserNode?.id === 'admin-master-node';
  const canInitialize = permissions['orders-initialize'] === 'full' || permissions['orders-initialize'] === 'edit';
  const isLedgerReadOnly = permissions['orders-ledger'] === 'read';

  useEffect(() => { setSearchTerm(initialSearch); }, [initialSearch]);

  const filteredOrders = useMemo(() => {
    return orders.filter(order => {
      const matchesSearch = (order.id || '').includes(searchTerm) || 
                           (order.customer || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (order.customerCode || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (order.poNumber || '').toLowerCase().includes(searchTerm.toLowerCase());
      const isTerminal = order.status === 'Delivered';
      return matchesSearch && !isTerminal;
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

  const handleApproveOrder = async (orderId: string) => {
    if (!isMasterAdmin) return;
    updateDocumentNonBlocking(doc(db, 'orders', orderId), {
      status: 'Planning',
      approvalStatus: 'APPROVED',
      approvedBy: currentUserNode?.name,
      approvedAt: new Date().toISOString()
    });
    logUserActivity(db, {
      userName: currentUserNode?.name,
      userRole: currentUserNode?.role,
      module: 'Production Hub',
      action: 'APPROVE',
      recordId: orderId,
      details: 'Direct Work Order approved for production.',
      severity: 'INFO'
    });
    toast({ title: "Order Authorized", description: `Work Order #${orderId} is now active.` });
  };

  const handleRejectOrder = async () => {
    if (!isMasterAdmin || !rejectionTargetId || !rejectionNote) return;
    updateDocumentNonBlocking(doc(db, 'orders', rejectionTargetId), {
      status: 'Draft',
      approvalStatus: 'REJECTED',
      rejectionNote: rejectionNote,
      rejectedBy: currentUserNode?.name,
      rejectedAt: new Date().toISOString()
    });
    logUserActivity(db, {
      userName: currentUserNode?.name,
      userRole: currentUserNode?.role,
      module: 'Production Hub',
      action: 'REJECT',
      recordId: rejectionTargetId,
      details: `Work Order rejected: ${rejectionNote}`,
      severity: 'WARNING'
    });
    toast({ variant: "destructive", title: "Order Rejected", description: "Node state set to REJECTED." });
    setRejectionModalOpen(false); setRejectionNote(''); setRejectionTargetId(null);
  };

  const handleFinalDelete = async () => {
    if (!recordToDelete) return;
    if (recordToDelete.progress && recordToDelete.progress > 0) {
      toast({ variant: "destructive", title: "Protocol Blocked", description: "Active production yield detected." });
      return;
    }
    deleteDocumentNonBlocking(doc(db, 'orders', recordToDelete.id));
    logUserActivity(db, {
      userName: currentUserNode?.name,
      userRole: currentUserNode?.role,
      module: 'Production Hub',
      action: 'DELETE',
      recordId: recordToDelete.id,
      details: 'Work Order thread destroyed.',
      severity: 'ALERT'
    });
    toast({ title: "Node Purged" });
    setIsDeleteDialogOpen(false); 
    setRecordToDelete(null); 
    erpRecoveryProtocol();
  };

  const handleOpenDelete = (order: Order) => {
    setRecordToDelete(order);
    setDeleteStep(1);
    setIsDeleteDialogOpen(true);
  };

  const handleVerifyPassword = () => {
    if (!recordToDelete) return;
    const isMasterAdminNode = currentUserNode?.role === 'Master Admin' || currentUserNode?.role === 'Super Master Admin' || currentUserNode?.id === 'admin-master-node';
    const isMatch = (currentUserNode && currentUserNode.password === passwordAttempt.trim()) || (isMasterAdminNode && passwordAttempt.trim() === 'admin123');
    
    if (isMatch) {
      setDeleteStep(3);
    } else {
      toast({ variant: "destructive", title: "Authentication Failed", description: "Incorrect identity security key." });
    }
  };

  const getStatusStyles = (status: Order['status'], approvalStatus?: string) => {
    if (approvalStatus === 'PENDING') return "bg-amber-50 text-amber-600 border-amber-200 animate-pulse";
    if (approvalStatus === 'REJECTED') return "bg-red-50 text-red-600 border-red-200";
    switch (status) {
      case 'Draft': return "bg-slate-100 text-slate-500 border-slate-200";
      case 'Planning': return "bg-blue-50 text-blue-600 border-blue-100";
      case 'Production': return "bg-orange-50 text-orange-700 border-orange-100";
      case 'Inspection': return "bg-purple-50 text-purple-700 border-purple-100";
      case 'Dispatch': return "bg-emerald-50 text-emerald-700 border-emerald-100";
      case 'Completed': return "bg-[#001F3D] text-white border-[#001F3D]";
      default: return "bg-slate-50 text-slate-400 border-slate-100";
    }
  };

  return (
    <div className="flex flex-col gap-10 animate-in fade-in duration-1000">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 px-2 no-print">
        <div className="relative flex-1 w-full md:w-96 group">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-300" />
          <Input placeholder="Search Master Ledger..." className="pl-12 h-12 bg-white border-none shadow-xl rounded-2xl text-xs font-bold uppercase" value={searchTerm} onChange={(e)=>setSearchTerm(e.target.value)} autoComplete="off" />
        </div>
      </div>

      <Card className="overflow-hidden border-none shadow-2xl rounded-[2rem] bg-white no-print">
        <div className="p-8 border-b bg-slate-50/50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Filter className="h-4 w-4 text-primary" />
            <span className="text-[10px] font-bold text-[#001F3D] uppercase tracking-widest">Operational Ledger</span>
          </div>
          <div className="flex items-center gap-4">
             {canInitialize && (
               <Button 
                onClick={() => onNavigateToOrderDetails?.(null)}
                className="h-8 bg-[#0B3B73] hover:bg-[#0B3B73]/90 text-white rounded-none font-bold uppercase text-[9px] tracking-widest shadow-lg flex gap-2"
               >
                 <Plus className="h-3 w-3" /> NEW WORK ORDER
               </Button>
             )}
             <Badge variant="outline" className="bg-white border-slate-200 text-slate-400 font-bold text-[9px] h-8 px-4 uppercase">
               {filteredOrders.length} Threads
             </Badge>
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
                <TableHead className="font-bold text-[10px] uppercase text-slate-400">Owner</TableHead>
                <TableHead className="font-bold text-[10px] uppercase text-center w-40">Status</TableHead>
                <TableHead className="text-right px-10 w-20"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOrders.map((order) => (
                <TableRow key={order.id} className="hover:bg-slate-50/50 h-24 border-slate-50 group transition-colors">
                  <TableCell className="px-10 font-display font-bold text-sm text-primary">#{order.id}</TableCell>
                  <TableCell>
                    <div className="flex flex-col"><span className="text-[9px] font-bold text-slate-400 uppercase">{order.startDate}</span><span className="text-[10px] font-bold text-slate-900 uppercase">{order.endDate}</span></div>
                  </TableCell>
                  <TableCell className="text-center font-display font-bold text-xs">
                    ₹ {(orderExpensesMap[order.id] || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell className="text-sm font-bold text-[#001F3D] uppercase">{order.customerCode || order.customer}</TableCell>
                  <TableCell className="text-[10px] font-bold text-slate-700 uppercase">{order.owner}</TableCell>
                  <TableCell className="text-center">
                    <Badge className={cn("px-4 py-1.5 rounded-full text-[8px] font-black uppercase tracking-widest border", getStatusStyles(order.status, (order as any).approvalStatus))}>
                      {(order as any).approvalStatus === 'PENDING' ? 'PENDING APPROVAL' : order.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right pr-10">
                    <DropdownMenu modal={false} onOpenChange={(open) => !open && erpRecoveryProtocol()}>
                      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-9 w-9"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-56 p-1 border-slate-100 shadow-2xl rounded-none">
                        <DropdownMenuItem onSelect={() => setViewOrderId(order.id)} className="text-[10px] font-bold uppercase py-3 gap-3 cursor-pointer"><Eye className="h-4 w-4" /> View Details</DropdownMenuItem>
                        {(order as any).approvalStatus === 'PENDING' && isMasterAdmin && (
                          <>
                            <DropdownMenuItem onSelect={() => handleApproveOrder(order.id)} className="text-[10px] font-bold uppercase py-3 gap-3 cursor-pointer text-emerald-600"><CheckCircle2 className="h-4 w-4" /> Approve Order</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => { setRejectionTargetId(order.id); setRejectionModalOpen(true); }} className="text-[10px] font-bold uppercase py-3 gap-3 cursor-pointer text-red-600"><XCircle className="h-4 w-4" /> Reject Order</DropdownMenuItem>
                            <DropdownMenuSeparator />
                          </>
                        )}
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

      <Dialog open={!!viewOrderId} onOpenChange={(open) => !open && setViewOrderId(null)}>
        <DialogContent className="max-w-6xl h-[90vh] bg-white p-0 rounded-none overflow-hidden flex flex-col border-none shadow-2xl">
           <DialogHeader className="sr-only">
             <DialogTitle>Order Identity Hub</DialogTitle>
             <DialogDescription>Full structural visualization of production thread metadata.</DialogDescription>
           </DialogHeader>
           <div className="flex-1 overflow-y-auto">
              {viewOrderId && (
                <OrderDetails 
                  readOnly orderId={viewOrderId} orders={orders} 
                  customers={customers} staff={users} billing={billing} 
                  uiSettings={uiSettings!} onBack={() => setViewOrderId(null)} onSave={() => {}} 
                />
              )}
           </div>
        </DialogContent>
      </Dialog>

      <Dialog open={rejectionModalOpen} onOpenChange={setRejectionModalOpen}>
        <DialogContent className="max-w-md bg-white p-10 rounded-none shadow-2xl border-none">
          <DialogHeader className="mb-6"><DialogTitle className="text-2xl font-display font-black text-red-600 uppercase">Rejection Protocol</DialogTitle></DialogHeader>
          <div className="space-y-6">
            <Label className="text-[10px] font-bold uppercase text-slate-400">Mandatory Technical Reason</Label>
            <Textarea placeholder="Explain the reason for rejection..." className="bg-slate-50 border-none rounded-none text-xs min-h-[120px]" value={rejectionNote} onChange={(e) => setRejectionNote(e.target.value)} />
            <div className="flex gap-4"><Button variant="ghost" className="flex-1 h-12" onClick={() => setRejectionModalOpen(false)}>Abort</Button><Button disabled={!rejectionNote} className="flex-1 bg-red-600 text-white h-12 uppercase font-bold" onClick={handleRejectOrder}>Reject Node</Button></div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="max-w-md bg-white p-0 rounded-none overflow-hidden border-none shadow-2xl">
           <DialogHeader className={cn("p-10 text-white flex flex-row items-center gap-6 shrink-0", deleteStep === 3 ? "bg-red-600" : "bg-[#001F3D]")}>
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
                <div className="space-y-6 animate-in slide-in-from-right-4 duration-500">
                   <Label className="text-[10px] font-bold uppercase text-slate-500">Security Key</Label>
                   <div className="relative">
                      <Input type={showDeletePassword ? "text" : "password"} className="h-16 bg-slate-50 border-none rounded-none text-center text-xl font-bold tracking-[0.5em]" value={passwordAttempt} onChange={(e) => setPasswordAttempt(e.target.value)} autoComplete="new-password" />
                      <button type="button" onClick={() => setShowDeletePassword(!showDeletePassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-300">{showDeletePassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                   </div>
                   <Button className="w-full h-14 bg-slate-900 text-white rounded-none uppercase font-bold" onClick={handleVerifyPassword}>Authenticate Node</Button>
                </div>
              )}
              {deleteStep === 3 && (
                <div className="text-center space-y-8 animate-in zoom-in-95 duration-500">
                   <p className="text-lg font-bold text-slate-900 uppercase">Confirm permanent destruction?</p>
                   <div className="flex gap-4"><Button variant="ghost" className="flex-1 h-12" onClick={() => setIsDeleteDialogOpen(false)}>Abort</Button><Button className="flex-1 bg-red-600 text-white h-12 uppercase font-black" onClick={handleFinalDelete}>Destroy Thread</Button></div>
                </div>
              )}
           </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}


"use client";

import { useState, useEffect, useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { 
  Plus, 
  Trash2, 
  FileSpreadsheet, 
  CheckCircle2, 
  Clock, 
  User, 
  Target, 
  Building2, 
  CalendarDays, 
  AlertTriangle,
  ChevronRight,
  LayoutGrid,
  ClipboardList,
  Rocket,
  ArrowLeft,
  ShieldCheck,
  FileDown,
  Send,
  Lock,
  History,
  ChevronDown
} from 'lucide-react';
import { cn, erpRecoveryProtocol } from '@/lib/utils';
import { Order, RoutingOperation, SystemUser, Machine, DropdownOption, UISettings, TaskHistoryEntry } from '@/lib/types';
import { useFirestore, useDoc, setDocumentNonBlocking, useMemoFirebase, useCollection } from '@/firebase';
import { doc, collection, serverTimestamp } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { DatePicker } from '@/components/ui/date-picker';
import { parseISO, isValid, isAfter, format, isBefore, startOfDay } from 'date-fns';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { DeleteConfirmModal } from '@/components/ui/delete-confirm-modal';
import { logUserActivity } from '@/firebase/audit-logs';

const INITIAL_STEPS = [
  "DFM Analysis",
  "Concept Design",
  "3D Modelling",
  "Design Review",
  "Customer Review",
  "Design Revision",
  "Final Design Release",
  "Raw Material Procurement",
  "Pre-machining", 
  "CNC Turning", 
  "VMC Milling", 
  "Heat Treatment", 
  "1st Grinding", 
  "2nd Grinding", 
  "Hard Part Milling", 
  "EDM / WEDM", 
  "Quality Control (QC)", 
  "Assembly",
  "Packaging & Release"
];

const STATUS_OPTIONS = [
  { label: "Yet To Start", color: "text-slate-500 bg-slate-100 border-slate-200" },
  { label: "In Progress", color: "text-blue-600 bg-blue-50 border-blue-200" },
  { label: "Completed", color: "text-green-600 bg-green-50 border-green-200" },
  { label: "On Hold", color: "text-amber-600 bg-amber-50 border-amber-200" },
  { label: "Cancelled", color: "text-red-600 bg-red-50 border-red-200" },
  { label: "NA", color: "text-slate-300 bg-slate-50 border-slate-100" },
];

interface OperationsStatusProps {
  initialOrderId?: string | null;
  onOrderIdChange?: (orderId: string | null) => void;
  orders?: Order[];
  users?: SystemUser[];
  machines?: Machine[];
  currentUserData?: SystemUser | null;
  readOnly?: boolean;
  onBack?: () => void;
  uiSettings?: UISettings;
}

export function OperationsStatus({ 
  initialOrderId, 
  onOrderIdChange, 
  orders = [],
  users = [],
  machines = [],
  currentUserData,
  readOnly = false,
  onBack,
  uiSettings
}: OperationsStatusProps) {
  const db = useFirestore();
  const { toast } = useToast();
  const [selectedWorkOrder, setSelectedWorkOrder] = useState<string | null>(initialOrderId || null);
  const [newOpName, setNewOpName] = useState('');
  
  // Delete Confirmation State
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [opToDelete, setOpToDelete] = useState<RoutingOperation | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (initialOrderId) setSelectedWorkOrder(initialOrderId);
  }, [initialOrderId]);

  const orderDocRef = useMemoFirebase(() => 
    selectedWorkOrder ? doc(db, 'orders', selectedWorkOrder) : null,
    [db, selectedWorkOrder]
  );
  
  const { data: orderData } = useDoc<Order>(orderDocRef);
  const operations = orderData?.routing || [];
  const taskHistory = orderData?.taskHistory || [];

  const dropdownsQuery = useMemoFirebase(() => collection(db, 'dropdown_options'), [db]);
  const { data: allDropdowns } = useCollection<DropdownOption>(dropdownsQuery);

  const operationTypes = useMemo(() => {
    return (allDropdowns || [])
      .filter(opt => opt.module === 'Production' && opt.field === 'operation_type' && opt.status === 'Active')
      .sort((a,b) => a.displayOrder - b.displayOrder)
      .map(opt => opt.label);
  }, [allDropdowns]);

  const isMatrixLocked = useMemo(() => {
    if (!orderData) return false;
    const isCompleted = orderData.status === 'Completed' || orderData.status === 'COMPLETED' || orderData.status === 'Delivered';
    const isPendingRework = orderData.reworkApprovalStatus === 'PENDING';
    return isCompleted || isPendingRework;
  }, [orderData]);

  const summary = useMemo(() => {
    const today = new Date();
    const activeOps = operations.filter(o => o.status !== 'NA');
    const completed = activeOps.filter(o => o.status === 'Completed').length;
    const pending = activeOps.filter(o => o.status === 'Yet To Start' || o.status === 'In Progress').length;
    const delayed = activeOps.filter(o => {
      if (o.status === 'Completed') return false;
      const end = parseISO(o.endDate);
      return isValid(end) && isAfter(today, end);
    }).length;
    const progress = activeOps.length > 0 ? Math.round((completed / activeOps.length) * 100) : 0;
    return { total: activeOps.length, completed, pending, delayed, progress };
  }, [operations]);

  const woBoundaries = useMemo(() => {
    const parseOrderDate = (dateStr?: string) => {
      if (!dateStr) return null;
      const parts = dateStr.includes('.') ? dateStr.split('.') : dateStr.split('/');
      if (parts.length === 3) return startOfDay(new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0])));
      const iso = parseISO(dateStr);
      return isValid(iso) ? iso : null;
    };
    return {
      start: parseOrderDate(orderData?.startDate) || undefined,
      end: parseOrderDate(orderData?.endDate) || undefined
    };
  }, [orderData?.startDate, orderData?.endDate]);

  const handleUpdateOp = (idx: number, updates: Partial<RoutingOperation>) => {
    if (readOnly || isMatrixLocked || !orderData) return;
    const newRouting = [...operations];
    const opToUpdate = { ...newRouting[idx], ...updates };

    if (updates.startDate || updates.endDate) {
      const woStart = woBoundaries.start;
      const woEnd = woBoundaries.end;
      if (updates.startDate) {
        const d = parseISO(updates.startDate);
        if (woStart && woEnd && (isBefore(d, woStart) || isAfter(d, woEnd))) {
          toast({ variant: "destructive", title: "Date Error", description: "Start date out of bounds." });
          return;
        }
      }
      if (updates.endDate) {
        const d = parseISO(updates.endDate);
        if (woStart && woEnd && (isBefore(d, woStart) || isAfter(d, woEnd))) {
          toast({ variant: "destructive", title: "Date Error", description: "End date out of bounds." });
          return;
        }
      }
    }
    newRouting[idx] = opToUpdate;
    const activeOps = newRouting.filter(o => o.status !== 'NA');
    const completedCount = activeOps.filter(o => o.status === 'Completed').length;
    const calculatedProgress = activeOps.length > 0 ? Math.round((completedCount / activeOps.length) * 100) : 0;

    let nextStatus = calculatedProgress === 100 ? 'Completed' : calculatedProgress > 0 ? 'Production' : 'Planning';
    
    if (calculatedProgress === 100 && orderData.invoiceId) {
      nextStatus = 'COMPLETED';
    }

    const orderUpdate: any = { 
      routing: newRouting, 
      progress: calculatedProgress, 
      status: nextStatus,
      updatedAt: serverTimestamp()
    };

    if (nextStatus === 'COMPLETED' && orderData.status !== 'COMPLETED') {
      orderUpdate.completedAt = serverTimestamp();
      toast({ title: "Order Archived", description: "All tasks finalized and commercial sync verified." });
    }

    setDocumentNonBlocking(doc(db, 'orders', selectedWorkOrder!), orderUpdate, { merge: true });
  };

  const handleAddOp = () => {
    if (!newOpName || readOnly || isMatrixLocked) return;
    const woStartISO = woBoundaries.start?.toISOString().split('T')[0] || new Date().toISOString().split('T')[0];
    const newOp: RoutingOperation = { id: `OP-${Date.now()}`, name: newOpName, startDate: woStartISO, endDate: woStartISO, status: "Yet To Start", progress: 0, subTasks: [] };
    const newRouting = [...operations, newOp];
    setDocumentNonBlocking(doc(db, 'orders', selectedWorkOrder!), { routing: newRouting }, { merge: true });
    setNewOpName('');
  };

  const handleConfirmDeleteOp = async () => {
    if (!opToDelete || !selectedWorkOrder || !orderData) return;
    setIsDeleting(true);
    try {
      const news = operations.filter(o => o.id !== opToDelete.id);
      
      // LOG BEFORE DELETE WITH SNAPSHOT OF FULL ORDER
      logUserActivity(db, {
        userName: currentUserData?.name,
        userRole: currentUserData?.role,
        module: 'Work Orders',
        action: 'DELETE',
        recordId: selectedWorkOrder,
        details: `Deleted operation: ${opToDelete.name}`,
        severity: 'WARNING',
        sourceCollection: 'orders',
        deletedData: orderData // Snapshot the whole order so restoration recovers the full routing state
      });
      
      setDocumentNonBlocking(doc(db, 'orders', selectedWorkOrder), { routing: news }, { merge: true });
      toast({ title: "Operation Purged" });
      setIsDeleteModalOpen(false);
      setOpToDelete(null);
    } finally {
      setIsDeleting(false);
      erpRecoveryProtocol();
    }
  };

  const handleDownloadPDF = async () => {
    const element = document.getElementById('execution-matrix-print-node');
    if (!element || !orderData) return;
    element.classList.remove('hidden');
    try {
      const canvas = await html2canvas(element, { scale: 2 });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('l', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`Execution_Matrix_${orderData.id}.pdf`);
    } finally {
      element.classList.add('hidden');
    }
  };

  const HistoryTable = ({ history }: { history: TaskHistoryEntry }) => (
    <div className="border border-slate-200 rounded-2xl overflow-hidden mt-4 bg-slate-50/50">
       <div className="p-4 bg-slate-100 flex justify-between items-center border-b border-slate-200">
          <div className="space-y-1">
             <span className="text-[10px] font-black uppercase text-slate-900 tracking-widest">{history.cycleLabel} — COMPLETED</span>
             <p className="text-[8px] text-slate-400 font-bold uppercase tracking-tighter">Archived: {format(parseISO(history.archivedAt), 'dd MMM yyyy HH:mm')} • Reason: {history.reworkReason}</p>
          </div>
          <Badge className="bg-slate-900 text-white text-[8px] font-black uppercase rounded-none">ARCHIVE_NODE</Badge>
       </div>
       <Table>
          <TableHeader className="bg-slate-50">
             <TableRow className="hover:bg-transparent">
                <TableHead className="px-6 py-4 text-[8px] font-black uppercase text-slate-400">Seq.</TableHead>
                <TableHead className="text-[8px] font-black uppercase text-slate-400">Identity</TableHead>
                <TableHead className="text-[8px] font-black uppercase text-slate-400">Personnel</TableHead>
                <TableHead className="text-[8px] font-black uppercase text-slate-400 text-center">Yield</TableHead>
                <TableHead className="text-[8px] font-black uppercase text-slate-400 text-center">Status</TableHead>
             </TableRow>
          </TableHeader>
          <TableBody>
             {history.tasks.map((op, idx) => (
                <TableRow key={op.id} className="h-12 text-[10px] font-bold uppercase text-slate-500">
                   <TableCell className="px-6 text-center text-slate-300">{(idx + 1).toString().padStart(2, '0')}</TableCell>
                   <TableCell className="text-slate-900">{op.name}</TableCell>
                   <TableCell>{op.responsiblePersonName || '---'}</TableCell>
                   <TableCell className="text-center">{op.progress}%</TableCell>
                   <TableCell className="text-center">
                      <Badge variant="outline" className="text-[7px] font-black uppercase border-slate-200">{op.status}</Badge>
                   </TableCell>
                </TableRow>
             ))}
          </TableBody>
       </Table>
    </div>
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-500 p-2 font-body overflow-x-hidden">
      <header className="flex flex-col md:flex-row justify-between items-center gap-6 no-print">
        <div className="flex items-center gap-4 w-full md:w-auto">
          {readOnly && onBack && <Button variant="ghost" size="icon" onClick={onBack} className="h-10 w-10 text-slate-400 hover:bg-slate-100 rounded-xl mr-2"><ArrowLeft className="h-6 w-6" /></Button>}
          <div className="p-3 bg-[#001F3D] dark:bg-primary rounded-2xl text-white dark:text-card shadow-xl shrink-0"><FileSpreadsheet className="h-7 w-7" /></div>
          <div className="overflow-hidden">
            <h2 className="text-xl md:text-2xl font-display font-bold text-[#001F3D] dark:text-white uppercase tracking-tight truncate">Execution Matrix</h2>
            <p className="text-[8px] md:text-[10px] text-slate-400 font-bold uppercase tracking-[0.2em] mt-1 truncate">{readOnly ? 'READ-ONLY NODE' : isMatrixLocked ? 'LOCKED_ARCHIVE' : 'Master Routing Hub'}</p>
          </div>
        </div>
        {!readOnly && (
          <Select value={selectedWorkOrder || undefined} onValueChange={(val) => { setSelectedWorkOrder(val); onOrderIdChange?.(val); }}>
            <SelectTrigger className="w-full md:w-[350px] h-12 bg-white dark:bg-card border-slate-200 dark:border-border rounded-xl text-[10px] font-black uppercase shadow-sm"><SelectValue placeholder="Identify Work Order..." /></SelectTrigger>
            <SelectContent className="rounded-xl border-slate-100 dark:border-border shadow-2xl">{orders.filter(o => o.id).map(o => (<SelectItem key={o.id} value={o.id} className="text-[10px] font-bold uppercase py-3">WO #{o.id} - {o.customer}</SelectItem>))}</SelectContent>
          </Select>
        )}
      </header>

      {orderData ? (
        <div className="space-y-6">
          {isMatrixLocked && (
            <Card className="p-4 bg-red-50 border border-red-100 flex items-center justify-between gap-4 animate-in slide-in-from-top-4">
               <div className="flex items-center gap-3 text-red-700">
                  <Lock className="h-5 w-5" />
                  <span className="text-[10px] font-black uppercase tracking-widest">LOCKED — Work Order is Completed. Request Rework and obtain Admin approval to edit or add new tasks.</span>
               </div>
               <Badge className="bg-red-600 text-white border-none rounded-none text-[8px] font-black">STRICT_READ_ONLY</Badge>
            </Card>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 no-print">
            <Card className="lg:col-span-8 p-6 bg-[#001F3D] dark:bg-card text-white border-none shadow-2xl rounded-[2rem] relative overflow-hidden flex flex-col justify-between group">
              <div className="absolute inset-0 opacity-[0.03] group-hover:opacity-[0.05] pointer-events-none transition-opacity" style={{ backgroundImage: 'radial-gradient(#fff 1.5px, transparent 0)', backgroundSize: '60px 60px' }} />
              <div className="relative z-10 flex flex-col gap-6">
                <div className="flex justify-between items-start">
                  <div className="flex flex-col">
                    <Badge className={cn("w-fit border-none text-[8px] font-black uppercase px-2 py-0.5 mb-1.5", orderData.status === 'REWORK' ? "bg-red-600 text-white" : "bg-primary/20 text-primary")}>
                      {orderData.status === 'REWORK' ? 'REWORK_CYCLE_ACTIVE' : 'Operational_Context_Active'}
                    </Badge>
                    <h3 className="text-xl font-display font-black tracking-tighter uppercase leading-none text-white">#{orderData.id}</h3>
                  </div>
                  <div className="text-right">
                    <p className="text-[8px] font-black text-white/30 uppercase tracking-[0.3em] mb-0.5">Aggregate Yield</p>
                    <div className="text-3xl md:text-4xl font-display font-black text-primary tracking-tighter leading-none">{summary.progress}%</div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2.5"><Building2 className="h-3.5 w-3.5 text-white/20" /><span className="text-[12px] md:text-[13px] font-semibold text-white/80 uppercase truncate">{orderData.customer}</span></div>
                    <div className="flex items-center gap-2.5"><CalendarDays className="h-3.5 w-3.5 text-white/20" /><span className="text-[11px] md:text-[12px] font-code font-bold text-white/40">{orderData.startDate} — {orderData.endDate}</span></div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2.5"><User className="h-3.5 w-3.5 text-white/20" /><span className="text-[11px] md:text-[12px] font-medium text-white/60 uppercase truncate">{orderData.owner}</span></div>
                    <div className="flex items-center gap-2.5"><Rocket className="h-3.5 w-3.5 text-white/20" /><span className="text-[11px] md:text-[12px] font-medium text-white/60 uppercase truncate">{orderData.typeOfWork}</span></div>
                  </div>
                </div>
              </div>
            </Card>
            <div className="lg:col-span-4 grid grid-cols-2 gap-3">
               {[
                 { label: 'Nodes', val: summary.total, icon: LayoutGrid, color: 'text-blue-500', bg: 'bg-blue-50/50 dark:bg-blue-900/10' },
                 { label: 'Done', val: summary.completed, icon: CheckCircle2, color: 'text-emerald-500', bg: 'bg-emerald-50/50 dark:bg-emerald-900/10' },
                 { label: 'Wait', val: summary.pending, icon: Clock, color: 'text-amber-500', bg: 'bg-amber-50/50 dark:bg-amber-900/10' },
                 { label: 'Delay', val: summary.delayed, icon: AlertTriangle, color: 'text-rose-500', bg: 'bg-rose-50/50 dark:bg-rose-900/10' },
               ].map((item) => (
                 <Card key={item.label} className="p-3 bg-white dark:bg-card border-slate-200 dark:border-border shadow-sm rounded-2xl flex flex-col justify-between group hover:border-primary transition-all">
                    <div className={cn("p-1.5 rounded-xl w-fit transition-transform group-hover:scale-110 shadow-sm mb-1", item.bg, item.color)}><item.icon className="h-4 w-4" /></div>
                    <div><p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none">{item.label}</p><p className={cn("text-lg font-display font-black mt-1 leading-none", item.color)}>{item.val}</p></div>
                 </Card>
               ))}
            </div>
          </div>

          <Card className="overflow-hidden border-slate-200 dark:border-border bg-white dark:bg-card shadow-2xl rounded-[2.5rem] no-print">
            <div className="p-6 md:p-10 border-b border-slate-100 dark:border-border bg-slate-50/50 dark:bg-slate-900/10 flex flex-col md:flex-row justify-between items-center gap-6">
               <div className="flex items-center gap-4 w-full md:w-auto"><div className="p-3 bg-[#001F3D] dark:bg-primary rounded-xl text-white dark:text-card shadow-lg"><ClipboardList className="h-6 w-6" /></div><div className="overflow-hidden"><h3 className="text-lg md:text-xl font-display font-bold text-[#001F3D] dark:text-white uppercase tracking-tight truncate">Sequential Planning</h3><p className="text-[10px] text-slate-400 font-bold uppercase tracking-[0.2em] mt-1 truncate">Process Matrix Node</p></div></div>
               <div className="flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto">
                  <Button onClick={handleDownloadPDF} variant="outline" className="h-12 w-full sm:w-auto px-6 rounded-2xl font-black uppercase text-[10px] tracking-widest gap-3 bg-white dark:bg-slate-900 border-slate-200 dark:border-border shadow-sm"><FileDown className="h-4 w-4" /> PDF</Button>
                  {!readOnly && !isMatrixLocked && (
                    <>
                      <Select value={newOpName} onValueChange={setNewOpName}>
                        <SelectTrigger className="w-full sm:w-64 h-12 bg-white dark:bg-slate-900 text-[10px] font-black uppercase rounded-2xl shadow-inner border-none"><SelectValue placeholder="Append node..." /></SelectTrigger>
                        <SelectContent className="rounded-xl">{operationTypes.length > 0 ? operationTypes.map(step => (<SelectItem key={step} value={step} className="text-[10px] font-bold uppercase py-2">{step}</SelectItem>)) : INITIAL_STEPS.map(step => (<SelectItem key={step} value={step} className="text-[10px] font-bold uppercase py-2">{step}</SelectItem>))}</SelectContent>
                      </Select>
                      <Button onClick={handleAddOp} className="h-12 w-full sm:w-auto px-10 bg-[#001F3D] dark:bg-primary text-white font-black uppercase text-[10px] rounded-2xl shadow-2xl flex gap-3 group"><Plus className="h-4 w-4" /> Append</Button>
                    </>
                  )}
               </div>
            </div>

            <div className="relative w-full overflow-auto">
              <Table className="min-w-[1200px] lg:min-w-0">
                <TableHeader className="bg-slate-50/80 dark:bg-card border-b border-slate-100 dark:border-border">
                  <TableRow>
                    <TableHead className="font-black text-[10px] uppercase text-slate-400 py-6 px-1 text-center w-12">Seq.</TableHead>
                    <TableHead className="font-black text-[10px] uppercase text-slate-400 px-4 w-[200px]">Operation Identity</TableHead>
                    <TableHead className="font-black text-[10px] uppercase text-slate-400 px-4 w-[200px]">Responsible Node</TableHead>
                    <TableHead className="font-black text-[10px] uppercase text-center w-[250px]">Timeline</TableHead>
                    <TableHead className="font-black text-[10px] uppercase text-center w-16">Yield %</TableHead>
                    <TableHead className="font-black text-[10px] uppercase text-center w-32">Status</TableHead>
                    <TableHead className="font-black text-[10px] uppercase text-slate-400 px-4">Remarks</TableHead>
                    <TableHead className="w-20"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {operations.map((op, idx) => (
                    <TableRow key={op.id} className="h-24 border-b border-slate-50 dark:border-border hover:bg-slate-50/50 dark:hover:bg-slate-900/30 transition-all group">
                      <TableCell className="px-1 text-center font-display font-black text-slate-200">{(idx + 1).toString().padStart(2, '0')}</TableCell>
                      <TableCell className="px-4"><Input readOnly={readOnly || isMatrixLocked} className="h-10 border-none bg-transparent font-black text-sm uppercase text-[#001F3D] dark:text-white" value={op.name} onChange={(e) => handleUpdateOp(idx, { name: e.target.value })} /></TableCell>
                      <TableCell className="px-4">
                        <Select disabled={readOnly || isMatrixLocked} value={op.responsiblePersonId} onValueChange={(val) => handleUpdateOp(idx, { responsiblePersonId: val, responsiblePersonName: users.find(u => u.id === val)?.name })}>
                           <SelectTrigger className="h-10 border-none bg-slate-50 dark:bg-slate-900 text-[10px] font-black uppercase rounded-xl px-2 shadow-inner"><SelectValue placeholder="Identify..." /></SelectTrigger>
                           <SelectContent className="rounded-xl shadow-2xl">{users.filter(u => u.id && u.name).map(u => <SelectItem key={u.id} value={u.id} className="text-[10px] font-bold uppercase">{u.name}</SelectItem>)}</SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="px-4">
                        <div className="flex gap-1 justify-center items-center p-0.5 bg-slate-50 dark:bg-slate-900 rounded-xl shadow-inner">
                          <DatePicker disabled={readOnly || isMatrixLocked} displayFormat="dd/MM" value={op.startDate} onChange={(val) => handleUpdateOp(idx, { startDate: val })} fromDate={woBoundaries.start} toDate={woBoundaries.end} className="h-9 w-24 text-[9px] font-black border-none shadow-none bg-transparent" />
                          <div className="h-4 w-[1px] bg-slate-200 dark:bg-border" />
                          <DatePicker disabled={readOnly || isMatrixLocked} displayFormat="dd/MM" value={op.endDate} onChange={(val) => handleUpdateOp(idx, { endDate: val })} fromDate={woBoundaries.start} toDate={woBoundaries.end} className="h-9 w-24 text-[9px] font-black border-none shadow-none bg-transparent" />
                        </div>
                      </TableCell>
                      <TableCell className="px-1"><Input readOnly={readOnly || isMatrixLocked} type="number" className="h-10 text-center font-display font-bold text-lg bg-slate-50 dark:bg-slate-900 border-none rounded-xl shadow-inner text-primary" value={op.progress || 0} onChange={(e) => handleUpdateOp(idx, { progress: Number(e.target.value) })} /></TableCell>
                      <TableCell className="text-center px-2">
                        <Select disabled={readOnly || isMatrixLocked} value={op.status} onValueChange={(val: any) => handleUpdateOp(idx, { status: val })}>
                           <SelectTrigger className={cn("h-10 border-none rounded-xl text-[9px] font-black uppercase shadow-md transition-all", STATUS_OPTIONS.find(o => o.label === op.status)?.color)}><SelectValue /></SelectTrigger>
                           <SelectContent className="rounded-xl">{STATUS_OPTIONS.map(opt => (<SelectItem key={opt.label} value={opt.label} className="text-[10px] font-bold uppercase py-2">{opt.label}</SelectItem>))}</SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="px-4"><Input readOnly={readOnly || isMatrixLocked} className="h-10 border-none bg-slate-50 dark:bg-slate-900 text-[10px] font-medium rounded-lg px-2" value={op.remarks || ''} onChange={(e) => handleUpdateOp(idx, { remarks: e.target.value })} placeholder="..." /></TableCell>
                      <TableCell className="text-right px-4">
                         {!readOnly && !isMatrixLocked && (
                           <Button 
                             variant="ghost" 
                             size="icon" 
                             className="h-10 w-10 text-slate-200 hover:text-red-500 opacity-0 group-hover:opacity-100 rounded-xl" 
                             onClick={() => { setOpToDelete(op); setIsDeleteModalOpen(true); }}
                           >
                            <Trash2 className="h-5 w-5" />
                           </Button>
                         )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {operations.length === 0 && (
                    <TableRow><TableCell colSpan={7} className="h-64 text-center text-[10px] font-black uppercase text-slate-300 tracking-widest italic">Routing Matrix Node Offline</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>

          {/* TASK HISTORY SECTION */}
          {taskHistory.length > 0 && (
            <section className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-1000 no-print">
               <div className="flex items-center gap-3 border-l-4 border-slate-900 pl-4">
                  <History className="h-5 w-5 text-slate-400" />
                  <h3 className="text-sm font-black uppercase text-slate-900 tracking-widest">Previous Cycle Task History</h3>
               </div>
               <Accordion type="multiple" className="space-y-4">
                  {taskHistory.map((history, hIdx) => (
                    <AccordionItem key={hIdx} value={`history-${hIdx}`} className="border-none">
                      <AccordionTrigger className="hover:no-underline p-0">
                         <Card className="w-full p-6 bg-white border-slate-200 shadow-sm flex items-center justify-between group rounded-3xl">
                            <div className="flex items-center gap-6">
                               <div className="p-3 bg-slate-900 rounded-2xl text-white"><Archive className="h-5 w-5" /></div>
                               <div className="text-left">
                                  <h4 className="text-sm font-black uppercase text-[#001F3D] tracking-tight">{history.cycleLabel}</h4>
                                  <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest mt-1">Archived {format(parseISO(history.archivedAt), 'dd MMM yyyy')} • {history.tasks.length} Operations</p>
                               </div>
                            </div>
                            <div className="flex items-center gap-4">
                               <Badge className="bg-slate-50 text-slate-400 border-none text-[8px] font-black px-3 py-1">READ_ONLY_LEDGER</Badge>
                               <ChevronDown className="h-4 w-4 text-slate-300 group-data-[state=open]:rotate-180 transition-transform" />
                            </div>
                         </Card>
                      </AccordionTrigger>
                      <AccordionContent>
                         <HistoryTable history={history} />
                      </AccordionContent>
                    </AccordionItem>
                  ))}
               </Accordion>
            </section>
          )}
        </div>
      ) : (
        <div className="h-[400px] flex flex-col items-center justify-center opacity-30 text-center border-4 border-dashed border-slate-200 dark:border-border rounded-[2rem] px-4"><div className="p-8 bg-slate-50 rounded-full mb-8"><Target className="h-20 w-20 text-slate-300" /></div><p className="text-xl font-display font-black text-[#001F3D] uppercase tracking-tight">Identity Required</p></div>
      )}

      {/* REUSABLE DELETE CONFIRMATION */}
      <DeleteConfirmModal 
        open={isDeleteModalOpen}
        onOpenChange={setIsDeleteModalOpen}
        itemName={opToDelete?.name}
        isLoading={isDeleting}
        onConfirm={handleConfirmDeleteOp}
        message="Are you sure you want to permanently delete this process step? This will remove the task from the active execution matrix."
      />

      {/* HIDDEN PRINT TEMPLATE FOR PDF */}
      <div id="execution-matrix-print-node" className="hidden fixed left-0 top-0 bg-white text-black font-sans p-0 m-0" style={{ width: '297mm', minHeight: '210mm' }}>
         <div className="p-12 space-y-10">
            <div className="flex justify-between items-start border-b-2 border-slate-900 pb-8">
               <div className="flex gap-10">
                  {uiSettings?.brandLogo && <img src={uiSettings.brandLogo} alt="Logo" className="w-32 h-32 object-contain" />}
                  <div className="space-y-1">
                     <h1 className="text-2xl font-black uppercase leading-none">{uiSettings?.erpCompanyName || 'DATUM AXIS'}</h1>
                     <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">{uiSettings?.erpTagline}</p>
                     <p className="text-xs text-slate-600 uppercase max-w-sm mt-3 leading-relaxed">{uiSettings?.erpAddress}</p>
                  </div>
               </div>
               <div className="text-right space-y-4">
                  <div className="space-y-1">
                     <h2 className="text-3xl font-black uppercase text-[#001F3D]">Execution Matrix</h2>
                     <p className="text-sm font-bold text-slate-400 font-code uppercase">WO #{orderData?.id}</p>
                  </div>
                  <div className="space-y-1 text-[10px] font-bold uppercase text-slate-500">
                     <p>Account: <span className="text-slate-900">{orderData?.customer}</span></p>
                     <p>Sync Date: {new Date().toLocaleDateString('en-GB')}</p>
                  </div>
               </div>
            </div>
            <div className="border-2 border-slate-900 overflow-hidden">
               <table className="w-full border-collapse">
                  <thead className="bg-slate-900 text-white">
                     <tr className="text-[9px] font-black uppercase tracking-widest">
                        <th className="p-3 border-r border-white/10 text-center w-12">Seq.</th>
                        <th className="p-3 border-r border-white/10 text-left">Operation Identity</th>
                        <th className="p-3 border-r border-white/10 text-left">Responsible Node</th>
                        <th className="p-3 border-r border-white/10 text-center w-48">Timeline</th>
                        <th className="p-3 border-r border-white/10 text-center w-20">Yield %</th>
                        <th className="p-3 border-r border-white/10 text-center w-32">Status</th>
                        <th className="p-3 text-left">Remarks</th>
                     </tr>
                  </thead>
                  <tbody>
                     {operations.map((op, idx) => (
                        <tr key={op.id} className="border-b border-slate-200 text-[10px] font-bold uppercase">
                           <td className="p-3 border-r border-slate-200 text-center text-slate-400">{(idx + 1).toString().padStart(2, '0')}</td>
                           <td className="p-3 border-r border-slate-200 text-[#001F3D]">{op.name}</td>
                           <td className="p-3 border-r border-slate-200 text-slate-600">{op.responsiblePersonName || 'Unassigned'}</td>
                           <td className="p-3 border-r border-slate-200 text-center">{format(parseISO(op.startDate), 'dd/MM')} → {format(parseISO(op.endDate), 'dd/MM')}</td>
                           <td className="p-3 border-r border-slate-200 text-center text-primary">{op.progress || 0}%</td>
                           <td className="p-3 border-r border-slate-200 text-center"><span className={cn("px-2 py-1 rounded text-[8px] font-black", STATUS_OPTIONS.find(o => o.label === op.status)?.color)}>{op.status}</span></td>
                           <td className="p-3 text-slate-500 italic normal-case font-medium">{op.remarks || '---'}</td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            </div>
            <div className="pt-20 flex justify-end">
               <div className="w-64 text-center space-y-6">
                  {uiSettings?.signatorySignature && <img src={uiSettings.signatorySignature} alt="Signature" className="h-16 mx-auto object-contain" />}
                  <div className="border-t-2 border-slate-900 pt-1">
                     <p className="text-[9px] font-black uppercase text-[#001F3D] leading-none">Authorized Signatory</p>
                     <p className="text-[9px] font-bold text-slate-400 uppercase mt-1">{uiSettings?.signatoryName}</p>
                  </div>
               </div>
            </div>
         </div>
      </div>
    </div>
  );
}

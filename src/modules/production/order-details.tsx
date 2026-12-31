
"use client";

import { useState, useEffect, useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { format, parseISO, isValid } from 'date-fns';
import { 
  ChevronLeft, 
  Save, 
  Plus, 
  Trash2, 
  Calendar as CalendarIcon, 
  DollarSign, 
  User, 
  Building2, 
  Hash, 
  CreditCard, 
  Target, 
  Clock, 
  ShieldCheck,
  FileText,
  Hammer,
  Sparkles,
  Link2,
  Cpu,
  BrainCircuit,
  Eye,
  UserCheck,
  Loader2,
  AlertCircle,
  ChevronRight,
  Send
} from 'lucide-react';
import { cn, getFinancialYear, formatDocNumber, erpRecoveryProtocol } from '@/lib/utils';
import { Customer, SystemUser as StaffMember, Order, UISettings, BillingRecord, BillingLineItem, DropdownOption } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { DatePicker } from '@/components/ui/date-picker';
import { useFirestore, useFirebase, useCollection, useMemoFirebase } from '@/firebase';
import { doc, runTransaction, getDoc, collection, setDoc, serverTimestamp } from 'firebase/firestore';
import { logUserActivity } from '@/firebase/audit-logs';
import { Textarea } from '@/components/ui/textarea';

interface OrderDetailsProps {
  orderId: string | null;
  prefilledData?: any;
  onBack: () => void;
  customers: Customer[];
  staff: StaffMember[];
  onSave: (order: Order) => void;
  orders: Order[];
  uiSettings: UISettings;
  billing?: BillingRecord[];
  readOnly?: boolean;
}

const WORK_TYPES = [
  "REWORK",
  "MOULD",
  "PRESS TOOL",
  "JIG & FIXTURE",
  "GAUGES"
];

const WORK_TYPE_CODES: Record<string, string> = {
  "REWORK": "RW",
  "MOULD": "MLD",
  "PRESS TOOL": "PT",
  "JIG & FIXTURE": "JF",
  "GAUGES": "GS"
};

const ORDER_STATUS_WORKFLOW = [
  "Draft",
  "Planning",
  "Production",
  "Inspection",
  "Dispatch",
  "Completed",
  "Delivered"
];

export function OrderDetails({ orderId, prefilledData, onBack, customers, staff, onSave, orders, uiSettings, billing = [], readOnly = false }: OrderDetailsProps) {
  const { firestore: db, auth, user: authUser, isOnline } = useFirebase();
  const { toast } = useToast();
  const isNew = !orderId;
  const [displayId, setDisplayId] = useState("");
  const [customer, setCustomer] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [customerCode, setCustomerCode] = useState("");
  const [lead, setLead] = useState("");
  const [projectOwner, setProjectOwner] = useState("");
  const [priority, setPriority] = useState<Order['priority']>('Medium');
  const [status, setStatus] = useState<Order['status']>('Planning');
  
  const [startDateStr, setStartDateStr] = useState("");
  const [endDateStr, setEndDateStr] = useState("");
  
  const [poNumber, setPoNumber] = useState("");
  const [poId, setPoId] = useState("");
  const [quotationId, setQuotationId] = useState("");
  const [jobWorkId, setJobWorkId] = useState("");
  const [typeOfWork, setTypeOfWork] = useState("");
  const [targetBudget, setTargetBudget] = useState("");
  const [orderItems, setOrderItems] = useState<BillingLineItem[]>([]);
  const [justification, setJustification] = useState("");
  const [isCommitting, setIsCommitting] = useState(false);

  // IDENTITY HUB
  const currentUserNode = useMemo(() => staff.find(u => u.id === (authUser?.uid)), [staff, authUser]);

  // Safe Case-Insensitive Admin Check
  const isAdmin = useMemo(() => {
    if (!currentUserNode) return false;
    const roleText = String(
      currentUserNode?.role ||
      currentUserNode?.userRole ||
      currentUserNode?.designation ||
      currentUserNode?.accessLevel ||
      currentUserNode?.name ||
      ''
    ).toUpperCase();

    return (
      (currentUserNode as any)?.isAdmin === true ||
      roleText.includes('ADMIN') ||
      roleText.includes('MASTER') ||
      currentUserNode?.id === 'admin-master-node'
    );
  }, [currentUserNode]);

  // DROPDOWN MASTER INTEGRATION
  const typeOfWorkQuery = useMemoFirebase(() => collection(db, 'dropdown_options'), [db]);
  const { data: dbOptions } = useCollection<DropdownOption>(typeOfWorkQuery);

  const mergedWorkTypes = useMemo(() => {
    const list = WORK_TYPES.map(label => ({
      label,
      code: WORK_TYPE_CODES[label],
      isSystem: true
    }));
    if (dbOptions) {
      const custom = dbOptions
        .filter(opt => opt.module === 'Production Hub' && opt.page === 'Work Orders' && opt.field === 'type_of_work' && opt.status === 'Active')
        .map(opt => ({
          label: opt.label,
          code: opt.value,
          isSystem: false
        }));
      const seenCodes = new Set(list.map(l => l.code));
      custom.forEach(c => {
        if (!seenCodes.has(c.code)) {
          list.push(c);
          seenCodes.add(c.code);
        }
      });
    }
    return list;
  }, [dbOptions]);

  const quotationsList = useMemo(() => {
    return (billing || []).filter(record => record.type === 'quotation');
  }, [billing]);

  const [nextSerialPreview, setNextSerialPreview] = useState<number | null>(null);

  useEffect(() => {
    if (orderId) {
      const existing = orders.find(o => o.id === orderId);
      if (existing) {
        setDisplayId(existing.id);
        setCustomer(existing.customer ?? '');
        setCustomerId(existing.customerId || "");
        setCustomerCode(existing.customerCode || "");
        setLead(existing.owner || "");
        setProjectOwner(existing.projectOwner || "");
        setPriority(existing.priority || 'Medium');
        setStatus(existing.status || 'Planning');
        setPoNumber(existing.poNumber || "");
        setPoId(existing.poId || "");
        setQuotationId(existing.quotationId || "");
        setJobWorkId(existing.jobWorkId || "");
        setTypeOfWork(existing.typeOfWork || "");
        setTargetBudget(existing.targetBudget || "");
        setOrderItems(existing.items || []);
        setJustification((existing as any).justification || "");
        
        const parseToISO = (str?: string) => {
          if (!str) return "";
          if (str.includes('.')) {
            const [d, m, y] = str.split('.');
            return `${y}-${m}-${d}`;
          }
          return str;
        };

        setStartDateStr(parseToISO(existing.startDate));
        setEndDateStr(parseToISO(existing.endDate));
      }
    } else {
      setDisplayId("PENDING_ALLOCATION");
      if (prefilledData) {
        setCustomer(prefilledData.customer || "");
        setCustomerId(prefilledData.customerId || "");
        const custRecord = customers.find(c => c.id === prefilledData.customerId || c.name === prefilledData.customer);
        if (custRecord) setCustomerCode(custRecord.shortCode || "");
        setQuotationId(prefilledData.id || prefilledData.quotationId || "");
        setJobWorkId(prefilledData.jobWorkId || "");
        const taxableBase = prefilledData.taxableValue || prefilledData.subTotal || 0;
        setTargetBudget((taxableBase * 0.5).toFixed(2));
        setOrderItems(prefilledData.items || []);
        setStartDateStr(new Date().toISOString().split('T')[0]);
      } else {
        setCustomer(""); setCustomerId(""); setCustomerCode(""); setLead(""); setProjectOwner(""); setPriority("Medium"); setStatus("Planning");
        setStartDateStr(""); setEndDateStr(""); setPoNumber(""); setPoId(""); setQuotationId("");
        setJobWorkId(""); setTypeOfWork(""); setTargetBudget(""); setOrderItems([]); setJustification("");
      }
    }
  }, [orderId, prefilledData, orders, customers]);

  useEffect(() => {
    if (isNew && customerCode && customerCode.length === 3 && typeOfWork) {
      const matchedType = mergedWorkTypes.find(t => t.label === typeOfWork);
      const typeCode = matchedType?.code || "GEN";
      const counterRef = doc(db, 'production_sequences', `${customerCode}_${typeCode}`);
      getDoc(counterRef).then(snap => {
        setNextSerialPreview((snap.exists() ? snap.data().current : 0) + 1);
      }).catch(err => {
        console.error('Sequence preview failed:', err);
      });
    } else {
      setNextSerialPreview(null);
    }
  }, [isNew, customerCode, typeOfWork, db, mergedWorkTypes]);

  const handleQuotationSelection = (selectedQId: string) => {
    setCustomer("");
    setCustomerId("");
    setCustomerCode("");
    setTargetBudget("");
    setOrderItems([]);
    setPoId("");
    setPoNumber("");
    setJustification("");

    if (selectedQId === 'DIRECT_WO') {
      setQuotationId("DIRECT_WO");
      toast({ title: "Direct Protocol Node", description: "Quotation requirement bypassed." });
      return;
    }
    
    if (selectedQId === 'MANUAL' || !selectedQId) {
      setQuotationId("");
      return;
    }

    const q = quotationsList.find(x => x.id === selectedQId || x.number === selectedQId);
    if (q) {
      setQuotationId(q.id);
      setCustomer(q.customerName);
      setCustomerId(q.customerId);
      const custRecord = customers.find(c => c.id === q.customerId || c.name === q.customerName);
      if (custRecord) setCustomerCode(custRecord.shortCode || "");
      const taxableBase = q.taxableValue || q.subTotal || 0;
      setTargetBudget((taxableBase * 0.5).toFixed(2));
      setOrderItems(q.items || []);
      toast({ title: "Matrix Synchronized", description: `Quotation #${q.number} linked.` });
    }
  };

  const handleCommitOrder = async () => {
    if (readOnly || isCommitting) return;
    if (!isOnline) { toast({ variant: "destructive", title: "Offline Lock" }); return; }
    if (!customer || !customerCode || !typeOfWork || !startDateStr || !endDateStr) {
      toast({ variant: "destructive", title: "Validation Failure" });
      return;
    }

    const isDirectWO = quotationId === 'DIRECT_WO';
    if (isDirectWO && !justification.trim()) {
      toast({ variant: "destructive", title: "Reason Required", description: "Direct Work Orders require operational justification." });
      return;
    }

    setIsCommitting(true);

    try {
      const formatDate = (isoStr: string) => {
        const date = parseISO(isoStr);
        return isValid(date) ? format(date, 'dd.MM.yyyy') : isoStr;
      };

      if (isNew && isDirectWO && !isAdmin) {
        // REQUEST WORKFLOW: Non-admin users must submit a request for Direct WOs
        const requestId = `REQ-${Date.now()}`;
        const requestData = {
          id: requestId,
          customer, customerId, customerCode,
          typeOfWork, startDate: formatDate(startDateStr), endDate: formatDate(endDateStr),
          priority, allocatedBudget: targetBudget, justification,
          projectOwner: projectOwner || 'Not Assigned',
          productionLead: lead || 'Unassigned',
          requestedBy: currentUserNode?.name || authUser?.displayName || 'System User',
          requestedById: authUser?.uid || '',
          requestedAt: serverTimestamp(),
          approvalStatus: 'PENDING',
          isDirectWO: true,
          items: orderItems
        };

        await setDoc(doc(db, 'work_order_requests', requestId), requestData);
        
        logUserActivity(db, {
          userName: currentUserNode?.name || authUser?.displayName || 'Master Admin',
          userRole: currentUserNode?.role || 'Personnel',
          module: 'Work Orders',
          action: 'REQUEST_DIRECT',
          recordId: requestId,
          details: 'Direct Work Order request submitted for Admin approval.',
          severity: 'INFO'
        });

        toast({ title: "Request Transmitted", description: "Direct Work Order submitted for Admin approval." });
        onBack();
        return;
      }

      const result = await runTransaction(db, async (transaction) => {
        const matchedType = mergedWorkTypes.find(t => t.label === typeOfWork);
        const typeCode = matchedType?.code || "GEN";
        const counterRef = doc(db, 'production_sequences', `${customerCode}_${typeCode}`);
        const counterDoc = await transaction.get(counterRef);
        
        const nextSerial = (counterDoc.exists() ? (counterDoc.data()?.current || 0) : 0) + 1;
        const finalId = isNew ? `${customerCode}-${typeCode}-${nextSerial.toString().padStart(3, '0')}` : displayId;

        const existingOrder = isNew ? null : orders.find(o => o.id === orderId);
        const currentProgress = existingOrder?.progress || 0;
        const currentInvoiceId = existingOrder?.invoiceId || '';
        
        let nextStatus = status;
        let completedAt = existingOrder?.completedAt || null;

        if (currentProgress === 100 && currentInvoiceId) {
          nextStatus = 'COMPLETED';
          completedAt = serverTimestamp();
        }

        const orderToSave: Order = {
          id: finalId,
          customer, customerId, customerCode,
          poNumber, poId, quotationId, jobWorkId, typeOfWork,
          startDate: formatDate(startDateStr), endDate: formatDate(endDateStr),
          priority, status: nextStatus, owner: lead || 'Unassigned', projectOwner: projectOwner || 'Not Assigned',
          targetBudget: targetBudget || '0', items: orderItems,
          progress: currentProgress,
          amountSpent: existingOrder?.amountSpent || '₹ 0.00',
          routing: existingOrder?.routing || [],
          completedAt: completedAt
        };

        if (isDirectWO) {
          (orderToSave as any).isDirectWO = true;
          (orderToSave as any).approvalStatus = 'APPROVED';
          (orderToSave as any).justification = justification;
        }

        transaction.set(doc(db, 'orders', finalId), orderToSave, { merge: true });
        
        if (isNew) {
           transaction.set(counterRef, { current: nextSerial }, { merge: true });
           if (quotationId && !isDirectWO) {
             transaction.update(doc(db, 'billing', quotationId), { orderId: finalId, orderNumber: finalId, status: 'Ordered' });
           }
        }

        return { success: true, id: finalId };
      });

      logUserActivity(db, {
        userName: currentUserNode?.name || authUser?.displayName || 'Master Admin',
        userRole: currentUserNode?.role || 'Personnel',
        module: 'Work Orders',
        action: isNew ? 'CREATE' : 'UPDATE',
        recordId: result.id,
        details: isNew ? 'Work Order initialized.' : 'Identity synchronized.',
        severity: 'INFO'
      });

      toast({ title: isNew ? "Work Order Finalized" : "Matrix Synchronized" });
      onBack();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Persistence Failure", description: err.message });
    } finally {
      setIsCommitting(false);
      erpRecoveryProtocol();
    }
  };

  const previewId = useMemo(() => {
    if (!isNew) return displayId;
    const code = customerCode && customerCode.length === 3 ? customerCode : "CODE";
    const matchedType = mergedWorkTypes.find(t => t.label === typeOfWork);
    const type = matchedType?.code || "TYPE";
    const seq = nextSerialPreview ? nextSerialPreview.toString().padStart(3, '0') : "SEQ";
    return `${code}-${type}-${seq}`;
  }, [isNew, displayId, customerCode, typeOfWork, nextSerialPreview, mergedWorkTypes]);

  const isDirectWOSelection = quotationId === 'DIRECT_WO';

  return (
    <div className="space-y-8 max-w-[1300px] mx-auto pb-20 animate-in fade-in duration-700">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 px-2 no-print">
        <div className="flex items-center gap-5">
          <button type="button" onClick={onBack} className="h-12 w-12 text-slate-400 hover:bg-slate-100 rounded-2xl flex items-center justify-center transition-all">
            <ChevronLeft className="h-7 w-7" />
          </button>
          <div>
            <h2 className="text-3xl font-display font-bold uppercase text-[#001F3D] tracking-tight leading-none">
              {readOnly ? 'View Order' : isNew ? 'Initialize Order' : 'Modify Order'}
            </h2>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-[0.3em] mt-1">Order Architecture v2.4</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <button type="button" onClick={onBack} className="h-12 px-6 rounded-xl text-slate-400 font-bold uppercase text-[10px] tracking-widest hover:text-slate-900 transition-all">Discard</button>
          {!readOnly && (
            <Button disabled={isCommitting} className="bg-[#001F3D] hover:bg-black text-white h-12 px-8 rounded-xl font-bold uppercase text-[10px] tracking-widest shadow-xl flex gap-3" onClick={handleCommitOrder}>
              {isCommitting ? <Loader2 className="h-4 w-4 animate-spin" /> : (isDirectWOSelection && !isAdmin) ? <Send className="h-4 w-4" /> : <Save className="h-4 w-4" />} 
              {isNew ? ((isDirectWOSelection && !isAdmin) ? 'Request Approval' : 'Finalize Order') : 'Sync Identity'}
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start px-2">
        <Card className="lg:col-span-8 p-10 bg-white border-slate-200/60 shadow-2xl rounded-[2.5rem] relative overflow-hidden">
          <div className="space-y-12 relative z-10">
            <div className="flex justify-between items-center border-b pb-4">
              <div className="flex items-center gap-3">
                <div className="h-1 w-10 bg-primary rounded-full" />
                <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.25em]">Traceability Matrix</h3>
              </div>
              <div className="bg-slate-900 text-white px-6 py-2 rounded-xl flex items-center gap-4 shadow-xl">
                 <span className="text-[8px] font-black text-white/40 uppercase tracking-widest">Serial Preview:</span>
                 <span className="text-xs font-code font-black text-primary uppercase">{previewId}</span>
              </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-10">
              <div className="space-y-3">
                <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1 flex items-center gap-2"><Link2 className="h-3 w-3" /> Quotation Linkage</Label>
                {isNew && !prefilledData ? (
                  <Select disabled={readOnly || isCommitting} value={quotationId} onValueChange={handleQuotationSelection}>
                    <SelectTrigger className="h-14 bg-slate-50 border-none rounded-xl text-xs font-bold font-code shadow-inner">
                      <SelectValue placeholder="Link Quotation..." />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl shadow-2xl border-slate-100">
                      <SelectItem value="DIRECT_WO" className="text-[10px] font-bold uppercase py-4 text-primary">DIRECT WORK ORDER (NO QUOTE)</SelectItem>
                      <SelectItem value="MANUAL" className="text-[10px] font-bold uppercase py-4">MANUAL ENTRY (BLANK)</SelectItem>
                      {quotationsList.map(q => <SelectItem key={q.id} value={q.id} className="text-[10px] font-bold uppercase py-4 font-code">{q.number} — {q.customerName}</SelectItem>)}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input value={quotationId === 'DIRECT_WO' ? 'DIRECT_WO (NO_QUOTE)' : (quotationsList.find(q=>q.id===quotationId)?.number || quotationId || 'MANUAL')} readOnly className="h-14 bg-slate-50 border-none rounded-xl text-xs font-bold font-code text-slate-400" />
                )}
              </div>

              <div className="space-y-3">
                <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1 flex items-center gap-2"><Building2 className="h-3 w-3" /> Customer Master</Label>
                <Select disabled={readOnly || isCommitting || (isNew && !!quotationId && !isDirectWOSelection)} value={customerId ?? ''} onValueChange={(id) => {
                  const c = customers.find(x => x.id === id);
                  if (c) { setCustomerId(id); setCustomer(c.name); setCustomerCode(c.shortCode || ""); }
                }}>
                  <SelectTrigger className="h-14 bg-slate-50 border-none rounded-xl text-xs font-bold uppercase shadow-inner"><SelectValue placeholder="Identify Account..." /></SelectTrigger>
                  <SelectContent className="rounded-xl shadow-2xl border-slate-100">{customers.map(c => <SelectItem key={c.id} value={c.id} className="text-[10px] font-bold uppercase py-4">{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>

              <div className="space-y-3">
                <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Customer Short Code</Label>
                <Input readOnly disabled maxLength={3} placeholder="???" className="h-14 bg-slate-100 border-none rounded-xl text-center font-code font-black text-lg uppercase" value={customerCode ?? ''} />
              </div>

              <div className="space-y-3">
                <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1 flex items-center gap-2"><Hammer className="h-3 w-3" /> Type of Work</Label>
                <Select disabled={readOnly || isCommitting} value={typeOfWork ?? ''} onValueChange={setTypeOfWork}>
                  <SelectTrigger className="h-14 bg-slate-50 border-none rounded-xl text-xs font-bold uppercase shadow-inner"><SelectValue placeholder="Identify type..." /></SelectTrigger>
                  <SelectContent className="rounded-xl shadow-2xl">{mergedWorkTypes.map(type => <SelectItem key={type.code} value={type.label} className="text-[10px] font-bold uppercase py-4">{type.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              
              <div className="space-y-3"><Label className="text-[10px] font-bold uppercase text-slate-500 ml-1">Execution Start</Label><DatePicker disabled={readOnly} value={startDateStr ?? ''} onChange={setStartDateStr} className="h-14" /></div>
              <div className="space-y-3"><Label className="text-[10px] font-bold uppercase text-slate-500 ml-1">Promised Delivery</Label><DatePicker disabled={readOnly} value={endDateStr ?? ''} onChange={setEndDateStr} className="h-14" /></div>
            </div>

            <div className="pt-6 space-y-10">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                <div className="space-y-3">
                  <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Allocated Budget (₹)</Label>
                  <div className="relative">
                    <Input disabled={readOnly || (isNew && !!quotationId && !isDirectWOSelection)} placeholder="0.00" className="h-16 bg-slate-50 border-none rounded-2xl font-display font-bold text-2xl text-[#001F3D] shadow-inner pl-12" value={targetBudget ?? ''} onChange={(e) => setTargetBudget(e.target.value)} />
                    <span className="absolute left-6 top-1/2 -translate-y-1/2 font-display font-bold text-2xl text-slate-300">₹</span>
                  </div>
                </div>
                <div className="space-y-3">
                  <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1 flex items-center gap-2"><UserCheck className="h-3 w-3" /> Project Owner</Label>
                  <Select disabled={readOnly} value={projectOwner ?? ''} onValueChange={setProjectOwner}>
                    <SelectTrigger className="h-14 bg-slate-50 border-none rounded-xl text-xs font-bold uppercase shadow-inner"><SelectValue placeholder="Identify Owner..." /></SelectTrigger>
                    <SelectContent className="rounded-xl shadow-2xl">{staff.filter(s => s.name).map(s => <SelectItem key={s.id} value={s.name} className="text-[10px] font-bold uppercase py-4">{s.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>

              {isDirectWOSelection && (
                <div className="space-y-3 animate-in slide-in-from-top-4 duration-500">
                   <Label className="text-[10px] font-bold uppercase text-rose-500 tracking-widest ml-1">Justification / Reason (Required)</Label>
                   <Textarea readOnly={readOnly} placeholder="e.g. Urgent internal rework / Verbal PO authorization..." className="min-h-[100px] bg-red-50/30 border-red-100 rounded-2xl text-xs font-medium" value={justification} onChange={(e)=>setJustification(e.target.value)} />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-12 pt-6">
              <div className="space-y-3">
                <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Priority Protocol</Label>
                <Select disabled={readOnly} value={priority ?? 'Medium'} onValueChange={(val: any) => setPriority(val)}>
                  <SelectTrigger className="h-12 bg-slate-50 border-none rounded-xl text-xs font-bold uppercase shadow-inner"><SelectValue /></SelectTrigger>
                  <SelectContent className="rounded-xl"><SelectItem value="High" className="text-xs font-bold uppercase py-3">FLASH_PRIORITY</SelectItem><SelectItem value="Medium" className="text-xs font-bold uppercase py-3">STANDARD</SelectItem><SelectItem value="Low" className="text-xs font-bold uppercase py-3">BACKLOG</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="space-y-3">
                <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Operational State</Label>
                <Select disabled={readOnly} value={status ?? 'Planning'} onValueChange={(val: any) => setStatus(val)}>
                  <SelectTrigger className="h-12 bg-slate-50 border-none rounded-xl text-xs font-bold uppercase shadow-inner"><SelectValue /></SelectTrigger>
                  <SelectContent className="rounded-xl">{ORDER_STATUS_WORKFLOW.map(s => <SelectItem key={s} value={s} className="text-xs font-bold uppercase py-3">{s}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </Card>

        <div className="lg:col-span-4 space-y-8 sticky top-24">
          <Card className="p-10 bg-[#001F3D] text-white border-none shadow-2xl rounded-[2.5rem] flex flex-col relative overflow-hidden group">
            <div className="space-y-10 flex-grow relative z-10">
              <div className="flex items-center justify-between">
                <h3 className="text-[10px] font-bold text-white/40 uppercase tracking-[0.25em]">Matrix Overview</h3>
                <Badge className="bg-primary/20 text-primary border-none text-[8px] font-bold uppercase px-2">ORDER_SYNC</Badge>
              </div>
              <div className="space-y-8">
                <div className="space-y-2">
                   <p className="text-[8px] font-black text-white/20 uppercase tracking-widest">Source Document</p>
                   <div className="flex items-center gap-3">
                      <div className="p-2 bg-white/5 rounded-lg text-primary"><FileText className="h-4 w-4" /></div>
                      <span className="text-xs font-bold font-code">{isDirectWOSelection ? 'DIRECT WORK ORDER (NO QUOTE)' : (quotationsList.find(q=>q.id===quotationId)?.number || 'MANUAL_ENTRY')}</span>
                   </div>
                </div>
                <div className="space-y-4">
                  <p className="text-[9px] font-bold uppercase text-white/30 tracking-widest">Linked Part Matrix ({orderItems.length})</p>
                  <div className="space-y-2">
                    {orderItems.map((item, idx) => (
                      <div key={idx} className="flex justify-between items-center py-2 border-b border-white/5">
                        <div className="flex items-center gap-3 overflow-hidden">
                           <span className="text-[10px] font-bold text-white/20">{(idx + 1).toString().padStart(2, '0')}</span>
                           <span className="text-[10px] font-bold text-white/60 uppercase truncate pr-2">{item.description}</span>
                        </div>
                        <span className="text-[10px] font-bold text-primary shrink-0">₹ {item.price?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                      </div>
                    ))}
                    {orderItems.length === 0 && <p className="text-[9px] text-white/20 font-bold uppercase italic text-center py-4">No Items Attached</p>}
                  </div>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

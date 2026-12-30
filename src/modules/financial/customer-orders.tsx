
"use client";

import { useState, useMemo, useCallback } from 'react';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  Search, 
  UserPlus, 
  Check, 
  Receipt,
  X,
  Building2,
  Archive,
  ChevronRight,
  FileText,
  ShoppingCart,
  Landmark,
  Target,
  DollarSign,
  Users,
  CheckCircle2,
  XCircle,
  Mail,
  Phone,
  LayoutGrid,
  ShieldCheck,
  Upload,
  User,
  ExternalLink,
  MoreVertical,
  Contact,
  CreditCard,
  ClipboardList,
  Edit2,
  Trash2,
  AlertTriangle,
  Lock,
  Fingerprint,
  Eye,
  EyeOff,
  Hash,
  RefreshCw,
  Sparkles,
  Loader2
} from 'lucide-react';
import { Customer, Vendor, BillingRecord, Order, SystemUser, PermissionLevel } from '@/lib/types';
import { cn, generateShortCode, erpRecoveryProtocol } from '@/lib/utils';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import { 
  Sheet, 
  SheetContent, 
  SheetHeader, 
  SheetTitle, 
  SheetDescription 
} from '@/components/ui/sheet';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { ScrollArea } from '@/components/ui/scroll-area';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { useFirestore, deleteDocumentNonBlocking, setDocumentNonBlocking } from '@/firebase';
import { doc } from 'firebase/firestore';
import { logUserActivity } from '@/firebase/audit-logs';

const GST_STATE_CODES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand",
  "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar",
  "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram",
  "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "25": "Daman and Diu",
  "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa",
  "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman and Nicobar Islands",
  "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory"
};

interface CustomerOrdersProps {
  customers: Customer[];
  vendors: Vendor[];
  billing: BillingRecord[];
  orders: Order[];
  users: SystemUser[];
  currentUser: string | null;
  onSaveCustomer: (customer: Customer) => void;
  onSaveVendor: (vendor: Vendor) => void;
}

export function CustomerOrders({ 
  customers, 
  vendors,
  billing, 
  orders, 
  users, 
  currentUser, 
  onSaveCustomer,
  onSaveVendor
}: CustomerOrdersProps) {
  const db = useFirestore();
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  
  const [isAddIdentityOpen, setIsAddIdentityOpen] = useState(false);
  const [editingIdentityId, setEditingIdentityId] = useState<string | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState(1);
  const [passwordAttempt, setPasswordAttempt] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isVerifyingPassword, setIsVerifyingPassword] = useState(false);
  const [isFetchingGst, setIsFetchingGst] = useState(false);

  const currentUserNode = useMemo(() => users.find(u => u.id === currentUser || u.username === currentUser || u.email === currentUser), [users, currentUser]);

  const customerIntelMap = useMemo(() => {
    const map: Record<string, any> = {};
    customers.forEach(customer => {
      const cBilling = billing.filter(r => r.customerId === customer.id || r.customerName === customer.name);
      const cOrders = orders.filter(o => o.customerId === customer.id || o.customer === customer.name);
      const invoiced = cBilling.filter(r => r.type === 'invoice').reduce((acc, r) => acc + (r.amount || 0), 0);
      const payments = cBilling.filter(r => r.type === 'inward_payment').reduce((acc, r) => acc + (r.amount || 0), 0);
      const outstanding = invoiced - payments;
      const poVal = cBilling.filter(r => r.type === 'purchase_order').reduce((acc, r) => acc + (r.amount || 0), 0);
      map[customer.id] = { poVal, outstanding, quotes: cBilling.filter(r => r.type === 'quotation').length, activeWO: cOrders.length };
    });
    return map;
  }, [customers, billing, orders]);

  const kpis = useMemo(() => {
    const active = customers.filter(c => c.status !== 'Closed').length;
    let totalOutstanding = 0;
    Object.values(customerIntelMap).forEach(intel => totalOutstanding += intel.outstanding);
    return { 
      total: customers.length, 
      active, 
      inactive: customers.length - active, 
      totalPO: billing.filter(r => r.type === 'purchase_order').reduce((acc, r) => acc + (r.amount || 0), 0), 
      outstanding: totalOutstanding 
    };
  }, [customers, billing, customerIntelMap]);

  const filteredItems = useMemo(() => {
    return customers.filter(item => {
      const matchesSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          item.gstNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (item.shortCode || '').toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus = activeFilter === 'All' || item.status === activeFilter;
      return matchesSearch && matchesStatus;
    });
  }, [searchTerm, customers, activeFilter]);

  const [newIdentity, setNewIdentity] = useState({
    name: '', shortCode: '', gstNumber: '', pan: '', contactPerson: '', contactNumber: '', email: '',
    address: '', shippingAddress: '', shippingSameAsBilling: true, customerType: 'Corporate',
    city: '', state: '', pincode: '', creditDays: '30', creditLimit: '0',
    attachments: { gstCert: '', panCard: '', tradeLicense: '', nda: '' }
  });

  const handleInputChange = (field: string, value: any) => {
    setNewIdentity(prev => {
      const updated = { ...prev, [field]: value };
      
      if (field === 'gstNumber') {
        const gstin = value.toUpperCase().trim();
        updated.gstNumber = gstin;
        if (gstin.length === 15) {
          updated.pan = gstin.substring(2, 12);
          const stateCode = gstin.substring(0, 2);
          updated.state = GST_STATE_CODES[stateCode] || prev.state;
        }
      }

      if (field === 'name' && !prev.shortCode) updated.shortCode = generateShortCode(value);
      if (field === 'address' && updated.shippingSameAsBilling) updated.shippingAddress = value;
      if (field === 'shippingSameAsBilling' && value === true) updated.shippingAddress = updated.address;
      return updated;
    });
  };

  const fetchGstDetails = async () => {
    const gstin = newIdentity.gstNumber.toUpperCase().trim();
    if (gstin.length !== 15) {
      toast({ variant: "destructive", title: "Invalid GSTIN", description: "Protocol requires exactly 15 characters." });
      return;
    }

    setIsFetchingGst(true);
    try {
      const response = await fetch(`/api/gst-lookup?gstin=${gstin}`);
      const data = await response.json();

      if (!response.ok) {
        if (data.configMissing) {
          toast({ 
            title: "Local Extraction Complete", 
            description: "PAN & State auto-filled from GSTIN. Add GST_API_KEY in .env to fetch full legal name and address." 
          });
        } else {
          throw new Error(data.error || 'Identity lookup failed.');
        }
        return;
      }

      setNewIdentity(prev => {
        const name = data.legalName || prev.name;
        const address = data.address || prev.address;
        return {
          ...prev,
          name: name,
          shortCode: generateShortCode(name),
          address: address,
          city: data.city || prev.city,
          state: data.state || prev.state,
          pincode: data.pincode || prev.pincode,
          shippingAddress: prev.shippingSameAsBilling ? address : prev.shippingAddress
        };
      });
      toast({ title: "Identity Synchronized", description: "Company metadata successfully mapped from GST node." });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Lookup Failed", description: err.message });
    } finally {
      setIsFetchingGst(false);
    }
  };

  const handleEditIdentity = (item: Customer) => {
    setSelectedCustomerId(null);
    setNewIdentity({
      name: item.name, shortCode: item.shortCode || generateShortCode(item.name), gstNumber: item.gstNumber,
      pan: item.pan || '', contactPerson: item.contactPerson, contactNumber: item.contactNumber, email: item.email,
      address: item.address, shippingAddress: item.shippingAddress, shippingSameAsBilling: item.shippingAddress === item.address,
      customerType: item.type || 'Corporate', city: item.city || '', state: item.state || '', pincode: item.pincode || '',
      creditDays: item.creditDays || '30', creditLimit: item.creditLimit || '0',
      attachments: item.attachments || { gstCert: '', panCard: '', tradeLicense: '', nda: '' }
    });
    setEditingIdentityId(item.id);
    setTimeout(() => setIsAddIdentityOpen(true), 0);
  };

  const handleSaveIdentity = async () => {
    if (!newIdentity.name.trim() || !newIdentity.city.trim()) {
      toast({ variant: "destructive", title: "Validation Error", description: "Company Name and City are required." });
      return;
    }
    
    setIsProcessing(true);
    try {
      const id = editingIdentityId || `CUST-${Math.floor(1000 + Math.random() * 9000)}`;
      const baseData: Customer = {
        ...newIdentity,
        id, 
        name: newIdentity.name, 
        shortCode: newIdentity.shortCode.toUpperCase().substring(0, 3),
        gstNumber: newIdentity.gstNumber.toUpperCase(), 
        pan: (newIdentity.pan || '').toUpperCase(),
        contactPerson: newIdentity.contactPerson, 
        contactNumber: newIdentity.contactNumber, 
        email: newIdentity.email,
        address: newIdentity.address, 
        shippingAddress: newIdentity.shippingSameAsBilling ? newIdentity.address : newIdentity.shippingAddress,
        type: 'Corporate', 
        location: newIdentity.city, 
        totalOrders: 0, 
        status: 'Active',
        attachments: newIdentity.attachments
      };
      
      await onSaveCustomer(baseData);
      
      logUserActivity(db, {
        userName: currentUserNode?.name || 'System Identity',
        userRole: currentUserNode?.role || 'Personnel',
        module: 'CRM Hub',
        action: editingIdentityId ? 'UPDATE' : 'CREATE',
        recordId: id,
        details: `${editingIdentityId ? 'Updated' : 'Created'} customer node: ${baseData.name}`,
        severity: 'INFO'
      });

      setIsAddIdentityOpen(false); 
      setEditingIdentityId(null);
    } finally {
      setIsProcessing(false);
      erpRecoveryProtocol();
    }
  };

  const handleVerifyPassword = () => {
    setIsVerifyingPassword(true);
    try {
      const isMasterAdminNode = currentUser === 'admin-master-node' || currentUserNode?.role === 'Master Admin' || currentUserNode?.role === 'Super Master Admin' || currentUserNode?.username === 'admin';
      const enteredPass = passwordAttempt.trim();
      
      const isUserMatch = currentUserNode && currentUserNode.password === enteredPass;
      const isMasterMatch = isMasterAdminNode && (enteredPass === 'admin123' || enteredPass === 'superadmin123');

      if (isUserMatch || isMasterMatch) {
        setDeleteStep(3);
      } else {
        toast({ 
          variant: "destructive", 
          title: "Authentication Failed", 
          description: "Incorrect identity security key." 
        });
      }
    } finally {
      setIsVerifyingPassword(false);
    }
  };

  const handleFinalDelete = async () => {
    if (!customerToDelete) return;
    setIsProcessing(true);
    try {
      // CAPTURE SNAPSHOT BEFORE DESTRUCTION
      logUserActivity(db, {
        userName: currentUserNode?.name || 'Admin Identity',
        userRole: currentUserNode?.role || 'Personnel',
        module: 'Customers',
        action: 'DELETE',
        recordId: customerToDelete.id,
        details: `Purged customer node: ${customerToDelete.name}`,
        severity: 'WARNING',
        sourceCollection: 'customers',
        deletedData: customerToDelete
      });

      await deleteDocumentNonBlocking(doc(db, 'customers', customerToDelete.id));
      
      setIsDeleteDialogOpen(false); 
      setCustomerToDelete(null); 
      setDeleteStep(1);
      toast({ title: "Identity Purged", description: "Ledger node removed successfully." });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Purge Failed", description: err.message });
    } finally {
      setIsProcessing(false);
      erpRecoveryProtocol();
    }
  };

  const handleOpenDelete = (record: Customer) => {
    setCustomerToDelete(record);
    setDeleteStep(1);
    setPasswordAttempt('');
    setShowDeletePassword(false);
    setTimeout(() => setIsDeleteDialogOpen(true), 0);
  };

  const resetWizard = () => {
    setEditingIdentityId(null);
    setNewIdentity({
      name: '', shortCode: '', gstNumber: '', pan: '', contactPerson: '', contactNumber: '', email: '',
      address: '', shippingAddress: '', shippingSameAsBilling: true, customerType: 'Corporate',
      city: '', state: '', pincode: '', creditDays: '30', creditLimit: '0',
      attachments: { gstCert: '', panCard: '', tradeLicense: '', nda: '' }
    });
  };

  const FormFieldRow = ({ label, required, children }: { label: string, required?: boolean, children: React.ReactNode }) => (
    <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-4 py-2 border-b border-slate-50 last:border-0 min-h-[64px]">
      <Label className="text-[13px] text-slate-500 font-bold uppercase tracking-widest md:col-span-4">
        {label}{required && <span className="text-red-500 ml-1">*</span>}
      </Label>
      <div className="md:col-span-8">{children}</div>
    </div>
  );

  return (
    <div className="space-y-8 animate-in fade-in duration-700 font-body">
      <header className="flex flex-col lg:flex-row justify-between items-center gap-6 px-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-3xl font-display font-black text-[#001F3D] uppercase tracking-tight">Customer Directory</h2>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.3em]">Master Identity Ledger</p>
        </div>
        <div className="flex items-center gap-4">
          <Input 
            placeholder="Search customers..." 
            className="h-11 w-72 rounded-none bg-white border-slate-200 text-[11px] font-bold uppercase" 
            value={searchTerm} 
            onChange={(e) => setSearchTerm(e.target.value)} 
            autoComplete="off"
          />
          <button onClick={() => { resetWizard(); setIsAddIdentityOpen(true); }} className="bg-[#001F3D] hover:bg-black text-white rounded-none h-11 px-8 font-bold text-[10px] uppercase shadow-xl transition-all">Onboard Customer</button>
        </div>
      </header>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 px-1">
        {[
          { label: 'Total', val: kpis.total, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'Active', val: kpis.active, icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50' },
          { label: 'Inactive', val: kpis.inactive, icon: XCircle, color: 'text-slate-400', bg: 'bg-slate-50' },
          { label: 'Outstanding', val: `₹ ${(kpis.outstanding / 100000).toFixed(1)}L`, icon: Landmark, color: 'text-rose-600', bg: 'bg-rose-50' },
          { label: 'PO Value', val: `₹ ${(kpis.totalPO / 100000).toFixed(1)}L`, icon: ShoppingCart, color: 'text-primary', bg: 'bg-primary/5' },
        ].map(item => (
          <Card key={item.label} className="p-4 bg-white border-slate-200 shadow-sm rounded-none flex flex-col justify-between group hover:border-primary transition-all">
            <div className="flex justify-between items-start mb-4">
               <p className="text-[7px] font-black uppercase text-slate-400 tracking-widest">{item.label}</p>
               <div className={cn("p-1.5 rounded-none shadow-sm", item.bg, item.color)}><item.icon className="h-3 w-3" /></div>
            </div>
            <p className={cn("text-xl font-display font-black", item.color)}>{item.val}</p>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden border-slate-200 bg-white shadow-2xl rounded-none">
        <div className="p-8 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between rounded-none">
           <h3 className="text-xl font-display font-bold text-[#001F3D] uppercase">Customer List</h3>
           <div className="flex items-center gap-4">
              <Select value={activeFilter} onValueChange={setActiveFilter}>
                <SelectTrigger className="w-[180px] h-10 bg-white text-[10px] font-bold uppercase border-slate-200 rounded-none shadow-sm">
                  <SelectValue placeholder="Filter Status" />
                </SelectTrigger>
                <SelectContent className="rounded-none">
                  <SelectItem value="All" className="text-[10px] font-bold uppercase">All Nodes</SelectItem>
                  <SelectItem value="Active" className="text-[10px] font-bold uppercase">Active Nodes</SelectItem>
                  <SelectItem value="Closed" className="text-[10px] font-bold uppercase">Archived Nodes</SelectItem>
                </SelectContent>
              </Select>
              <Badge variant="outline" className="bg-white border-slate-200 text-slate-400 font-bold text-[9px] h-10 px-4 uppercase rounded-none">{filteredItems.length} Records</Badge>
           </div>
        </div>
        <div className="overflow-x-auto">
          <Table className="rounded-none">
            <TableHeader className="bg-white border-b border-slate-100 rounded-none">
              <TableRow className="rounded-none">
                <TableHead className="font-bold text-[9px] uppercase py-6 px-8 rounded-none w-16 text-center">Code</TableHead>
                <TableHead className="font-bold text-[9px] uppercase">Customer / Account</TableHead>
                <TableHead className="font-bold text-[9px] uppercase">Type / City</TableHead>
                <TableHead className="font-bold text-[9px] uppercase">GSTIN</TableHead>
                <TableHead className="font-bold text-[9px] uppercase">Outstanding</TableHead>
                <TableHead className="font-bold text-[9px] uppercase text-center">Status</TableHead>
                <TableHead className="font-bold text-[9px] uppercase text-right px-10">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="rounded-none">
              {filteredItems.map(item => (
                <TableRow key={item.id} className="hover:bg-slate-50/50 h-20 group rounded-none">
                  <TableCell className="px-8 text-center border-r border-slate-50">
                     <Badge className="bg-[#001F3D] text-white border-none font-code font-black text-[10px] uppercase tracking-tighter px-2.5 py-1">{item.shortCode || '???'}</Badge>
                  </TableCell>
                  <TableCell className="px-8 rounded-none" onClick={() => setSelectedCustomerId(item.id)}>
                     <div className="flex flex-col cursor-pointer"><span className="text-sm font-black text-[#001F3D] uppercase group-hover:text-primary">{item.name}</span><span className="text-[8px] text-slate-400 font-code font-bold uppercase mt-1">ID: {item.id}</span></div>
                  </TableCell>
                  <TableCell><span className="text-[10px] font-bold text-slate-700 uppercase">{item.city || item.location}</span></TableCell>
                  <TableCell><span className="text-xs font-code font-bold text-slate-500 uppercase">{item.gstNumber || '---'}</span></TableCell>
                  <TableCell><span className="text-sm font-display font-black text-rose-600">₹ {customerIntelMap[item.id]?.outstanding.toLocaleString()}</span></TableCell>
                  <TableCell className="text-center"><Badge className={cn("text-[9px] font-bold uppercase px-3 rounded-none", item.status === 'Active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-400')}>{item.status || 'Active'}</Badge></TableCell>
                  <TableCell className="text-right px-10 rounded-none">
                    <DropdownMenu modal={false} onOpenChange={(open) => !open && erpRecoveryProtocol()}>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-9 w-9 rounded-none hover:bg-slate-100"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56 rounded-none p-1 shadow-2xl border-slate-100">
                          <DropdownMenuItem onSelect={() => setSelectedCustomerId(item.id)} className="text-[10px] font-bold uppercase py-3 rounded-none gap-3 cursor-pointer"><ExternalLink className="h-4 w-4" /> View Profile</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => handleEditIdentity(item)} className="text-[10px] font-bold uppercase py-3 rounded-none gap-3 cursor-pointer"><Edit2 className="h-4 w-4" /> Edit</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onSelect={() => handleOpenDelete(item)} className="text-[10px] font-bold uppercase py-3 rounded-none gap-3 text-red-600 cursor-pointer"><Trash2 className="h-4 w-4" /> Delete</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Dialog open={isAddIdentityOpen} onOpenChange={(open) => {
        setIsAddIdentityOpen(open);
        if (!open) { setEditingIdentityId(null); erpRecoveryProtocol(); }
      }}>
        <DialogContent className="max-w-4xl h-[92vh] bg-white p-0 rounded-none flex flex-col gap-0 border-none">
          <DialogHeader className="p-8 bg-slate-50 border-b border-slate-100 flex flex-row justify-between items-center rounded-none shrink-0">
             <div className="flex items-center gap-4">
                <div className="p-3 bg-[#001F3D] text-white rounded-none">
                   {editingIdentityId ? <Edit2 className="h-6 w-6" /> : <UserPlus className="h-6 w-6" />}
                </div>
                <div>
                   <DialogTitle className="text-2xl font-display font-black text-[#001F3D] uppercase">{editingIdentityId ? 'MODIFY IDENTITY' : 'NEW CUSTOMER ONBOARDING'}</DialogTitle>
                   <DialogDescription className="text-[10px] font-bold uppercase text-slate-400 tracking-widest mt-1">Institutional Identity Profile Matrix</DialogDescription>
                </div>
             </div>
          </DialogHeader>
          <ScrollArea className="flex-1">
             <div className="p-10 space-y-12">
                <div className="max-w-3xl mx-auto space-y-8">
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-2"><Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Company Name *</Label><Input className="h-12 bg-slate-50 border-none rounded-none font-bold text-xs" value={newIdentity.name} onChange={(e)=>handleInputChange('name', e.target.value)} /></div>
                      <div className="space-y-2">
                        <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1 flex items-center gap-2"><Hash className="h-3 w-3" /> Customer Short Code (3 letters)</Label>
                        <Input maxLength={3} placeholder="SMI" className="h-12 bg-white border-2 border-primary/10 rounded-none font-black uppercase font-code text-center text-lg focus-visible:ring-primary/20" value={newIdentity.shortCode} onChange={(e)=>handleInputChange('shortCode', e.target.value.toUpperCase())} />
                      </div>
                   </div>
                   
                   <FormFieldRow label="GSTIN">
                     <div className="relative group">
                       <Input 
                         placeholder="ENTER GSTIN NUMBER" 
                         className="h-12 pr-32 bg-slate-50/50 border-slate-200 rounded-none font-bold uppercase text-xs focus-visible:ring-emerald-500/20"
                         value={newIdentity.gstNumber}
                         onChange={(e) => handleInputChange('gstNumber', e.target.value)}
                       />
                       <Button 
                         disabled={isFetchingGst}
                         className="absolute right-1 top-1 h-10 bg-[#001F3D] hover:bg-black text-white text-[10px] font-black uppercase rounded-none px-4 gap-2"
                         onClick={fetchGstDetails}
                       >
                         {isFetchingGst ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                         FETCH
                       </Button>
                     </div>
                   </FormFieldRow>

                   <div className="grid grid-cols-2 gap-6">
                      <div className="space-y-2"><Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">PAN Number</Label><Input className="h-12 bg-slate-50 border-none rounded-none uppercase font-code text-xs" value={newIdentity.pan} onChange={(e)=>handleInputChange('pan', e.target.value)} /></div>
                      <div className="space-y-2"><Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">State</Label><Input className="h-12 bg-slate-50 border-none rounded-none font-bold text-xs uppercase" value={newIdentity.state} onChange={(e)=>handleInputChange('state', e.target.value)} /></div>
                   </div>

                   <div className="grid grid-cols-2 gap-6">
                      <div className="space-y-2"><Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Contact Person</Label><Input className="h-12 bg-slate-50 border-none rounded-none font-bold text-xs" value={newIdentity.contactPerson} onChange={(e)=>handleInputChange('contactPerson', e.target.value)} /></div>
                      <div className="space-y-2"><Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Contact Number</Label><Input className="h-12 bg-slate-50 border-none rounded-none font-bold text-xs" value={newIdentity.contactNumber} onChange={(e)=>handleInputChange('contactNumber', e.target.value)} /></div>
                   </div>

                   <div className="space-y-2"><Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Network Email</Label><Input className="h-12 bg-slate-50 border-none rounded-none font-bold text-xs" value={newIdentity.email} onChange={(e)=>handleInputChange('email', e.target.value)} /></div>

                   <div className="space-y-6 pt-10 border-t border-slate-100">
                      <div className="flex items-center gap-3 mb-6">
                        <div className="h-1 w-8 bg-primary rounded-none" />
                        <h3 className="text-sm font-black uppercase text-[#001F3D] tracking-widest">Address Matrix</h3>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                        <div className="space-y-2">
                          <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Billing Address</Label>
                          <Textarea 
                            placeholder="Enter billing address node..." 
                            className="min-h-[100px] bg-slate-50 border-none rounded-none text-xs font-medium resize-none shadow-inner"
                            value={newIdentity.address}
                            onChange={(e) => handleInputChange('address', e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <div className="flex items-center justify-between px-1">
                            <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest">Shipping Address</Label>
                            <div className="flex items-center gap-3 bg-slate-50 px-3 py-1 border border-slate-100">
                              <span className="text-[8px] font-black uppercase text-slate-400 tracking-tighter">Same as Billing</span>
                              <Switch 
                                checked={newIdentity.shippingSameAsBilling}
                                onCheckedChange={(v) => handleInputChange('shippingSameAsBilling', v)}
                                className="scale-75"
                              />
                            </div>
                          </div>
                          <Textarea 
                            readOnly={newIdentity.shippingSameAsBilling}
                            placeholder="Enter shipping destination..." 
                            className={cn(
                              "min-h-[100px] border-none rounded-none text-xs font-medium resize-none shadow-inner transition-all",
                              newIdentity.shippingSameAsBilling ? "bg-slate-100/50 text-slate-400" : "bg-slate-50 text-slate-700"
                            )}
                            value={newIdentity.shippingAddress}
                            onChange={(e) => handleInputChange('shippingAddress', e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-6">
                        <div className="space-y-2">
                          <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">City *</Label>
                          <Input className="h-12 bg-slate-50 border-none rounded-none font-bold text-xs shadow-inner" value={newIdentity.city} onChange={(e)=>handleInputChange('city', e.target.value)} />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">State</Label>
                          <Input className="h-12 bg-slate-50 border-none rounded-none font-bold text-xs shadow-inner" value={newIdentity.state} onChange={(e)=>handleInputChange('state', e.target.value)} />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Pin Code</Label>
                          <Input className="h-12 bg-slate-50 border-none rounded-none font-bold text-xs shadow-inner" value={newIdentity.pincode} onChange={(e)=>handleInputChange('pincode', e.target.value)} />
                        </div>
                      </div>
                   </div>
                </div>
             </div>
          </ScrollArea>
          <DialogFooter className="p-8 bg-slate-50 border-t border-slate-100 flex justify-end gap-4 rounded-none">
             <Button variant="ghost" className="h-14 px-10 rounded-none font-bold uppercase text-[10px] tracking-widest" onClick={()=>setIsAddIdentityOpen(false)}>Cancel</Button>
             <Button disabled={isProcessing} className="h-14 px-16 bg-[#001F3D] text-white rounded-none font-bold uppercase text-[10px] tracking-widest shadow-xl flex gap-3" onClick={handleSaveIdentity}>
                {isProcessing ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Save Customer
             </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteDialogOpen} onOpenChange={(open) => {
        setIsDeleteDialogOpen(open);
        if (!open) { setCustomerToDelete(null); setDeleteStep(1); setPasswordAttempt(''); setShowDeletePassword(false); erpRecoveryProtocol(); }
      }}>
        <DialogContent className="max-w-md bg-white border-none shadow-2xl p-0 rounded-none overflow-hidden">
           <DialogHeader className={cn("p-8 text-white flex flex-row items-center gap-4 rounded-none shrink-0", deleteStep === 3 ? "bg-red-600" : "bg-[#001F3D]")}>
              {deleteStep === 3 ? <AlertTriangle className="h-12 w-12" /> : <ShieldCheck className="h-12 w-12" />}
              <div>
                <DialogTitle className="text-2xl font-display font-black uppercase tracking-tight">{deleteStep === 3 ? 'FINAL DESTRUCTION' : 'SECURITY VERIFICATION'}</DialogTitle>
                <DialogDescription className="text-white/40 font-bold uppercase text-[9px] tracking-widest mt-1">Identity verification protocol active.</DialogDescription>
              </div>
           </DialogHeader>
           <div className="p-10 space-y-10">
              {deleteStep === 1 && (
                <div className="space-y-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
                   <div className="p-8 bg-slate-50 border border-slate-100 rounded-none space-y-4">
                      <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Customer Identity</p>
                      <div className="space-y-2">
                        <h4 className="text-xl font-black text-[#001F3D] uppercase tracking-tight">{customerToDelete?.name}</h4>
                        <p className="text-xs font-bold text-slate-500 uppercase tracking-tighter">ID: {customerToDelete?.id}</p>
                      </div>
                   </div>
                   <p className="text-sm font-medium text-slate-600 leading-relaxed">You are attempting to purge a customer node. This action is irreversible. Please verify your identity before continuing.</p>
                   <div className="flex gap-4">
                      <Button variant="ghost" className="flex-1 rounded-none h-14 font-black uppercase text-[10px]" onClick={() => setIsDeleteDialogOpen(false)}>Abort Protocol</Button>
                      <Button className="flex-1 bg-[#001F3D] text-white rounded-none h-14 font-black uppercase text-[10px] shadow-xl" onClick={() => setDeleteStep(2)}>Execute Verification</Button>
                   </div>
                </div>
              )}
              {deleteStep === 2 && (
                <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-500">
                   <div className="space-y-3">
                      <Label className="text-[10px] font-bold uppercase text-slate-500 tracking-widest ml-1">Identity Security Key (Password)</Label>
                      <div className="relative">
                        <Input 
                          type={showDeletePassword ? "text" : "password"} 
                          className="h-16 bg-slate-50 border-none rounded-none text-center text-xl font-bold tracking-[0.5em] focus-visible:ring-primary/20" 
                          placeholder="••••••••" 
                          value={passwordAttempt} 
                          onChange={(e) => setPasswordAttempt(e.target.value)} 
                          autoComplete="new-password"
                        />
                        <button type="button" onClick={() => setShowDeletePassword(!showDeletePassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-300 hover:text-[#001F3D] transition-colors">{showDeletePassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                      </div>
                   </div>
                   <div className="flex gap-4">
                      <Button variant="ghost" className="flex-1 font-black uppercase text-[10px]" onClick={() => setDeleteStep(1)}>Protocol Back</Button>
                      <Button disabled={isVerifyingPassword || !passwordAttempt} className="flex-1 bg-blue-600 text-white h-14 font-black uppercase text-[10px] shadow-xl" onClick={handleVerifyPassword}>
                        {isVerifyingPassword ? <RefreshCw className="h-4 w-4 animate-spin" /> : 'Authenticate Node'}
                      </Button>
                   </div>
                </div>
              )}
              {deleteStep === 3 && (
                <div className="space-y-10 text-center animate-in zoom-in-95 duration-500">
                   <p className="text-lg font-bold text-slate-900 uppercase tracking-tight leading-snug">Confirm permanent destruction of this Customer node?</p>
                   <div className="flex gap-4">
                      <Button variant="ghost" className="flex-1 h-14 font-black uppercase text-[10px] text-slate-400" onClick={() => setIsDeleteDialogOpen(false)}>Cancel Deletion</Button>
                      <Button disabled={isProcessing} className="flex-1 bg-red-600 text-white h-14 font-black uppercase text-[10px] shadow-2xl shadow-red-600/30" onClick={handleFinalDelete}>
                        {isProcessing ? <RefreshCw className="h-4 w-4 animate-spin" /> : 'Delete Permanently'}
                      </Button>
                   </div>
                </div>
              )}
           </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}


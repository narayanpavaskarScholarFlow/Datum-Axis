
"use client";

import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  Package, 
  Search, 
  Plus, 
  History, 
  Boxes, 
  Archive, 
  Edit3,
  Trash2,
  Loader2
} from 'lucide-react';
import { InventoryItem, SystemUser } from '@/lib/types';
import { cn, erpRecoveryProtocol } from '@/lib/utils';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription 
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, deleteDocumentNonBlocking } from '@/firebase';
import { doc } from 'firebase/firestore';
import { logUserActivity } from '@/firebase/audit-logs';
import { DeleteConfirmModal } from '@/components/ui/delete-confirm-modal';

interface InventoryManagementProps {
  items: InventoryItem[];
  onSaveItem: (item: InventoryItem) => void;
  currentUserData?: SystemUser | null;
}

export function InventoryManagement({ items, onSaveItem, currentUserData }: InventoryManagementProps) {
  const db = useFirestore();
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  
  // Delete State
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<InventoryItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [formData, setFormData] = useState({
    name: '', sku: '', category: 'Raw Material', quantity: 0, unit: 'Units', location: 'Bin A1'
  });

  const filteredItems = items.filter(item => 
    (item.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (item.sku || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleSave = () => {
    if (!formData.name || !formData.sku) { toast({ variant: "destructive", title: "Validation Error" }); return; }
    const item: InventoryItem = {
      id: editingItem?.id || `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      name: formData.name, sku: formData.sku, category: formData.category, quantity: Number(formData.quantity), unit: formData.unit, location: formData.location,
      status: Number(formData.quantity) > 10 ? 'In Stock' : Number(formData.quantity) > 0 ? 'Low Stock' : 'Out of Stock'
    };
    onSaveItem(item);
    toast({ title: "Ledger Updated" });
    setIsAddOpen(false);
    setEditingItem(null);
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    try {
      // LOG BEFORE DELETE
      logUserActivity(db, {
        userName: currentUserData?.name || 'Admin',
        userRole: currentUserData?.role || 'Personnel',
        module: 'Inventory',
        action: 'DELETE',
        recordId: itemToDelete.sku,
        details: `Purged inventory item: ${itemToDelete.name}`,
        severity: 'WARNING',
        sourceCollection: 'inventory',
        deletedData: itemToDelete
      });

      await deleteDocumentNonBlocking(doc(db, 'inventory', itemToDelete.id));
      toast({ title: "Item Purged" });
      setIsDeleteModalOpen(false);
      setItemToDelete(null);
    } finally {
      setIsDeleting(false);
      erpRecoveryProtocol();
    }
  };

  return (
    <div className="space-y-10 animate-in fade-in duration-1000 px-2">
      <header className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6 px-2">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3 text-primary font-bold text-xs uppercase tracking-[0.2em]">
            <Package className="h-4 w-4" />
            Stock & Warehousing
          </div>
          <h2 className="text-4xl font-display font-bold tracking-tight text-[#001F3D] uppercase">Inventory Ledger</h2>
        </div>
        <Button className="rounded-xl bg-[#001F3D] hover:bg-black text-white gap-2 h-11 px-8 font-bold text-[10px] uppercase tracking-widest shadow-xl" onClick={() => { setEditingItem(null); setFormData({ name: '', sku: '', category: 'Raw Material', quantity: 0, unit: 'Units', location: 'Bin A1' }); setIsAddOpen(true); }}><Plus className="h-4 w-4" /> Add Item</Button>
      </header>

      <Card className="overflow-hidden border-slate-200 bg-white shadow-2xl rounded-[2rem]">
        <div className="p-8 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="relative w-full md:w-96 group">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 group-focus-within:text-primary transition-colors" />
            <Input placeholder="Search SKU or Identity..." className="pl-12 h-12 bg-white border-slate-200 rounded-2xl text-xs font-bold uppercase shadow-sm" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
          </div>
        </div>
        <Table>
          <TableHeader className="bg-white">
            <TableRow className="hover:bg-transparent border-slate-100">
              <TableHead className="font-bold text-[10px] uppercase text-slate-400 py-6 px-10">Item Identification</TableHead>
              <TableHead className="font-bold text-[10px] uppercase text-slate-400">Classification</TableHead>
              <TableHead className="font-bold text-[10px] uppercase text-center w-32">In-Hand Qty</TableHead>
              <TableHead className="font-bold text-[10px] uppercase text-center w-40">Status</TableHead>
              <TableHead className="text-right px-10 w-32"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredItems.map(item => (
              <TableRow key={item.id} className="hover:bg-slate-50/50 h-24 border-slate-50 group transition-colors">
                <TableCell className="px-10">
                  <div className="flex flex-col"><span className="text-sm font-black text-[#001F3D] uppercase tracking-tight">{item.name}</span><span className="text-[10px] text-slate-400 font-code font-bold uppercase mt-1">SKU: {item.sku}</span></div>
                </TableCell>
                <TableCell><Badge variant="outline" className="text-[9px] font-bold uppercase py-1 px-3 bg-white border-slate-200">{item.category}</Badge></TableCell>
                <TableCell className="text-center font-code font-bold text-slate-700">
                   <span className="text-sm">{item.quantity}</span> <span className="text-[9px] text-slate-400 ml-1">{item.unit}</span>
                </TableCell>
                <TableCell className="text-center">
                  <Badge className={cn(
                    "text-[9px] font-bold uppercase px-4 py-1.5 rounded-full border shadow-sm", 
                    item.status === 'In Stock' ? "bg-emerald-50 text-emerald-700 border-emerald-100" : "bg-amber-50 text-amber-700 border-amber-100"
                  )}>
                    {item.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-right px-10">
                   <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-all">
                      <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-300 hover:text-primary rounded-xl" onClick={() => { setEditingItem(item); setFormData({ ...item }); setIsAddOpen(true); }}><Edit3 className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-300 hover:text-red-500 rounded-xl" onClick={() => { setItemToDelete(item); setIsDeleteModalOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
                   </div>
                </TableCell>
              </TableRow>
            ))}
            {filteredItems.length === 0 && (
               <TableRow><TableCell colSpan={5} className="h-64 text-center opacity-30 uppercase font-black text-xs tracking-widest">Inventory Node Null</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="max-w-xl bg-white border-none shadow-2xl rounded-[2.5rem] p-10">
          <DialogHeader className="mb-8">
            <div className="p-4 bg-primary/10 rounded-2xl w-fit mb-4"><Plus className="h-8 w-8 text-primary" /></div>
            <DialogTitle className="text-3xl font-display font-bold text-[#001F3D] uppercase">Stock Registry</DialogTitle>
          </DialogHeader>
          <div className="space-y-8">
            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-2"><Label className="text-[10px] font-bold uppercase text-slate-500 ml-1">Part Name *</Label><Input className="h-12 bg-slate-50 border-none rounded-xl font-bold" value={formData.name} onChange={(e)=>setFormData({...formData, name: e.target.value})} /></div>
              <div className="space-y-2"><Label className="text-[10px] font-bold uppercase text-slate-500 ml-1">SKU / ID *</Label><Input className="h-12 bg-slate-50 border-none rounded-xl font-code font-bold uppercase" value={formData.sku} onChange={(e)=>setFormData({...formData, sku: e.target.value})} /></div>
            </div>
            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-2"><Label className="text-[10px] font-bold uppercase text-slate-500 ml-1">Quantity</Label><Input type="number" className="h-12 bg-slate-50 border-none rounded-xl font-bold text-center" value={formData.quantity} onChange={(e)=>setFormData({...formData, quantity: Number(e.target.value)})} /></div>
              <div className="space-y-2"><Label className="text-[10px] font-bold uppercase text-slate-500 ml-1">Location Node</Label><Input className="h-12 bg-slate-50 border-none rounded-xl font-bold uppercase" value={formData.location} onChange={(e)=>setFormData({...formData, location: e.target.value})} /></div>
            </div>
            <Button className="w-full h-14 bg-[#001F3D] hover:bg-black text-white rounded-2xl font-black uppercase text-[10px] shadow-xl" onClick={handleSave}>Synchronize Ledger</Button>
          </div>
        </DialogContent>
      </Dialog>

      <DeleteConfirmModal 
        open={isDeleteModalOpen}
        onOpenChange={setIsDeleteModalOpen}
        itemName={itemToDelete?.name}
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        message="Are you sure you want to permanently purge this item from the institutional stock ledger?"
      />
    </div>
  );
}

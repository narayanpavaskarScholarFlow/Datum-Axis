"use client";

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { 
  Plus, 
  Trash2, 
  Save, 
  ChevronRight, 
  CheckCircle2, 
  ZoomIn, 
  ZoomOut,
  X,
  RotateCcw,
  Layout,
  Settings2,
  Box,
  History,
  Type,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Eye,
  Lock,
  Unlock,
  Undo,
  Redo,
  TableProperties,
  ShieldCheck,
  ShieldAlert,
  Send,
  FileCheck,
  FileBadge,
  Database,
  FileDown,
  Printer,
  Loader2,
  AlertTriangle,
  ImageIcon,
  Zap,
  Check,
  ChevronLeft,
  Bold,
  Italic,
  Baseline,
  Highlighter,
  Upload,
  MoreVertical,
  Minus,
  Columns,
  MousePointer2,
  Crosshair,
  CircleDot
} from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { PrintLayout, LayoutElement, UISettings, TemplateStatus, BillingRecord, Customer, PermissionLevel, BillingLineItem, Order } from '@/lib/types';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where, orderBy, limit, doc } from 'firebase/firestore';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

// --- CONSTANTS ---

const DOCUMENT_TYPES = [
  "Quotation", 
  "Invoice", 
  "Proforma", 
  "Delivery Challan", 
  "Purchase Order", 
  "Purchase Invoice",
  "Credit Note",
  "Debit Note",
  "Order", 
  "Timeline"
];

const FONT_FAMILIES = [
  { name: 'Standard Sans', value: 'Inter' },
  { name: 'Space Grotesk', value: 'Space Grotesk' },
  { name: 'Source Code', value: 'Source Code Pro' },
  { name: 'Serif', value: 'serif' },
  { name: 'Monospace', value: 'monospace' },
  { name: 'Arial', value: 'Arial' },
  { name: 'Calibri', value: 'Calibri' },
  { name: 'Times New Roman', value: 'Times New Roman' },
];

const BORDER_STYLES = [
  { label: 'Classic Solid', value: 'solid' },
  { label: 'Formal Double', value: 'double' },
  { label: 'Dashed Matrix', value: 'dashed' },
  { label: 'Dotted Trace', value: 'dotted' },
];

const BORDER_COLORS = [
  { label: 'Deep Navy', value: '#0B3B73' },
  { label: 'Charcoal', value: '#1E293B' },
  { label: 'Solid Black', value: '#000000' },
  { label: 'Slate Gray', value: '#64748B' },
];

const SECTION_LIBRARY = [
  { id: 'logo', label: 'Company Logo' },
  { id: 'companyInfo', label: 'Company Info' },
  { id: 'title', label: 'Document Title' },
  { id: 'docNumber', label: 'Doc Number' },
  { id: 'docDate', label: 'Doc Date' },
  { id: 'validityDate', label: 'Validity Date' }, 
  { id: 'billTo', label: 'Bill To' },
  { id: 'shipTo', label: 'Ship To' },
  { id: 'productMatrix', label: 'Product Matrix' },
  { id: 'billingDetails', label: 'Financial Summary' },
  { id: 'commercialTerms', label: 'Terms & Conditions' },
  { id: 'bankDetails', label: 'Bank Details' },
  { id: 'signature', label: 'Digital Signature' },
  { id: 'watermark', label: 'Company Watermark' },
  { id: 'footer', label: 'Footer' },
];

// --- DYNAMIC RENDERER ---

const DynamicA4Renderer = ({ 
  record, 
  layout, 
  uiSettings, 
  selectedElementId, 
  onElementClick,
  isPickAndPlaceActive,
  ghostElement,
  onDragStart,
  onDragMove,
  onDragEnd,
  draggingId
}: { 
  record: Partial<BillingRecord>, 
  layout: PrintLayout, 
  uiSettings: UISettings,
  selectedElementId: string | null,
  onElementClick: (id: string) => void,
  isPickAndPlaceActive: boolean,
  ghostElement?: { x: number, y: number, label: string } | null,
  onDragStart: (id: string, e: React.PointerEvent) => void,
  onDragMove: (e: React.PointerEvent) => void,
  onDragEnd: (e: React.PointerEvent) => void,
  draggingId: string | null
}) => {
  const isRevised = record.revisionNumber && parseInt(record.revisionNumber) > 0;
  const showBorder = layout.showPageBorder !== false;

  const getSectionStyles = (id: string) => {
    const s = layout.sections.find(section => section.id === id);
    if (!s) return { display: 'none' };
    return {
      fontSize: `${s.fontSize || 10}pt`,
      fontFamily: s.fontFamily || 'Inter',
      fontWeight: s.fontWeight || 'normal',
      fontStyle: s.fontStyle || 'normal',
      textAlign: s.textAlign || 'left',
      backgroundColor: id === 'watermark' ? 'transparent' : `rgba(255, 255, 255, ${1 - (s.opacity ?? 0)})`,
      color: s.color || 'inherit',
    };
  };

  const renderSection = (id: string) => {
    const s = layout.sections.find(section => section.id === id);
    if (!s || !s.visible) return null;

    switch (id) {
      case 'logo': return (
        <div className="w-full h-full flex items-center justify-center p-1 pointer-events-none">
          {(record.companyLogo || uiSettings.brandLogo) && <img src={record.companyLogo || uiSettings.brandLogo} className="max-h-full max-w-full object-contain" alt="Logo" />}
        </div>
      );
      case 'companyInfo': return (
        <div className="space-y-0.5 leading-tight uppercase font-bold text-slate-700 pointer-events-none">
           <p className="text-[1.2em] font-black text-[#001F3D]">{record.companyName || uiSettings.erpCompanyName}</p>
           <p className="text-[0.7em] text-primary">{record.companyTagline || uiSettings.erpTagline}</p>
           <p className="text-[0.65em] text-slate-500 mt-1 whitespace-pre-wrap">{record.companyAddress || uiSettings.erpAddress}</p>
           <p className="text-[0.65em] text-slate-900 mt-1">GSTIN: {record.companyGst || uiSettings.erpGstNumber}</p>
        </div>
      );
      case 'title': return <h2 className="font-display font-black uppercase text-[#001F3D] pointer-events-none">{record.type?.replace('_', ' ')}</h2>;
      case 'docNumber': return <p className="font-code font-bold text-[#001F3D] pointer-events-none">#{record.number || record.id}</p>;
      case 'docDate': return <p className="font-bold text-slate-500 uppercase tracking-tighter pointer-events-none">DATE: {record.date || record.startDate}</p>;
      case 'validityDate': return <p className="font-bold text-slate-500 uppercase tracking-tighter pointer-events-none">VALID UNTIL: {record.dueDate || record.endDate || '---'}</p>;
      case 'billTo': return (
        <div className="space-y-1 text-slate-700 uppercase pointer-events-none">
           <p className="text-[11px] font-black text-[#001F3D]">{record.customerName || record.customer}</p>
           <p className="text-[9px] font-medium leading-relaxed whitespace-pre-wrap">{record.address}</p>
           <p className="text-[9px] font-black text-slate-900 mt-2">GST: {record.gstNumber || '---'}</p>
        </div>
      );
      case 'productMatrix': 
        return (
        <table className="w-full border-2 border-[#001F3D] border-collapse pointer-events-none">
           <thead className="bg-[#001F3D] text-white">
              <tr className="text-[7px] font-black uppercase tracking-wider">
                 <th className="p-2 border-r border-white/10 text-center w-[10mm]">SR.</th>
                 <th className="p-2 border-r border-white/10 text-left">IDENTITY PROTOCOL & DESCRIPTION</th>
                 <th className="p-2 border-r border-white/10 text-center w-[18mm]">HSN/SAC</th>
                 <th className="p-2 border-r border-white/10 text-center w-[12mm]">QTY</th>
                 <th className="p-2 border-r border-white/10 text-right w-[24mm] pr-2">RATE (₹)</th>
                 <th className="p-2 border-r border-white/10 text-center w-[12mm]">GST %</th>
                 {isRevised && <th className="p-2 border-r border-white/10 text-center w-[15mm]">DISCOUNT (%)</th>}
                 <th className="p-2 text-right w-[24mm] pr-4">TOTAL (₹)</th>
              </tr>
           </thead>
           <tbody>
              {(record.items || []).map((item, idx) => (
                <tr key={idx} className="border-t border-slate-100 text-[9px] font-bold break-inside-avoid">
                   <td className="text-center py-4 border-r border-slate-100 align-top text-slate-300">{idx+1}</td>
                   <td className="p-2 border-r border-slate-100">
                      <div className="flex flex-col gap-2 items-start">
                        <span className="text-[#001F3D] font-black uppercase leading-tight">{item.description}</span>
                        {item.note && <span className="text-[7px] text-slate-500 font-medium normal-case whitespace-pre-wrap leading-relaxed">{item.note}</span>}
                        {item.imageUrl && (
                          <div className="w-[30mm] h-[25mm] bg-white border border-slate-100 p-1 shrink-0 flex items-center justify-center overflow-hidden">
                            <img src={item.imageUrl} className="max-h-full max-w-full object-contain" alt="Product" />
                          </div>
                        )}
                      </div>
                   </td>
                   <td className="text-center font-code py-4 border-r border-slate-100 text-slate-500 align-top">{item.hsn}</td>
                   <td className="text-center py-4 border-r border-slate-100 text-[#001F3D] align-top">{item.qty}</td>
                   <td className="text-right pr-2 py-4 border-r border-slate-100 text-[#001F3D] align-top font-bold">₹ {item.price?.toLocaleString(undefined, {minimumFractionDigits: 2})}</td>
                   <td className="text-center py-4 border-r border-slate-100 text-slate-500 align-top">{item.gstRate}%</td>
                   {isRevised && <td className="text-center py-4 border-r border-white/10 text-primary align-top">{item.discount}%</td>}
                   <td className="text-right pr-4 py-4 text-[#001F3D] align-top font-black">₹ {item.total?.toLocaleString(undefined, {minimumFractionDigits: 2})}</td>
                </tr>
              ))}
           </tbody>
        </table>
      );
      case 'billingDetails': return (
        <div className="space-y-1.5 text-right w-full pointer-events-none">
          <div className="flex justify-between gap-10 text-[10px] font-bold text-slate-400">
            <span>SUBTOTAL (EXCL. TAX)</span>
            <span className="text-slate-700">₹ {record.subTotal?.toLocaleString(undefined, {minimumFractionDigits: 2})}</span>
          </div>
          {isRevised && record.discountTotal && record.discountTotal > 0 && (
            <div className="flex justify-between gap-10 text-[10px] font-bold text-rose-500">
              <span>DISCOUNT</span>
              <span>- ₹ {record.discountTotal.toLocaleString(undefined, {minimumFractionDigits: 2})}</span>
            </div>
          )}
          <div className="flex justify-between gap-10 text-[10px] font-bold text-slate-50">
            <span>GST MATRIX TOTAL</span>
            <span className="text-slate-700">₹ {record.taxTotal?.toLocaleString(undefined, {minimumFractionDigits: 2})}</span>
          </div>
          <div className="border-y-2 border-[#001F3D] py-2 flex justify-between gap-10 text-lg font-display font-black text-[#001F3D] bg-[#FFFDE7] px-4 -mx-4">
            <span>GRAND TOTAL</span>
            <span>₹ {record.amount?.toLocaleString(undefined, {minimumFractionDigits: 2})}</span>
          </div>
        </div>
      );
      case 'commercialTerms': return (
        <div className="space-y-1 pointer-events-none">
           <h4 className="text-[10px] font-black uppercase tracking-widest text-[#001F3D] border-l-4 border-primary pl-2 mb-1">TERMS & CONDITIONS</h4>
           <div className="text-[9px] text-slate-500 whitespace-pre-wrap leading-relaxed">{record.terms || 'Standard industrial terms apply.'}</div>
        </div>
      );
      case 'bankDetails': return (
        <div className="space-y-1 pointer-events-none">
           <h4 className="text-[10px] font-black uppercase tracking-widest text-[#001F3D] border-l-4 border-emerald-500 pl-2 mb-1">BANK SETTLEMENT MATRIX</h4>
           <div className="text-[9px] text-slate-700 font-bold uppercase">
              <p>{record.erpBankName || uiSettings.erpBankName}</p>
              <p>A/C: {record.erpBankAccountNumber || uiSettings.erpBankAccountNumber}</p>
              <p>IFSC: {record.erpBankIFSC || uiSettings.erpBankIFSC}</p>
           </div>
        </div>
      );
      case 'signature': return (
        <div className="flex flex-col items-center gap-2 pointer-events-none">
           {record.signatorySignature || uiSettings.signatorySignature ? <img src={record.signatorySignature || uiSettings.signatorySignature} className="max-h-16 object-contain" /> : <div className="h-10 w-20 border-2 border-dashed border-slate-100" />}
           <div className="text-center"><p className="text-[10px] font-black uppercase">{record.signatoryName || uiSettings.signatoryName}</p><p className="text-[8px] font-bold text-slate-400 uppercase tracking-tighter">Authorized Signatory</p></div>
        </div>
      );
      case 'watermark': return (
        <div 
          className="absolute inset-0 flex items-center justify-center pointer-events-none z-0"
          style={{ opacity: s.opacity ?? 0.05 }}
        >
          {(record.companyLogo || uiSettings.brandLogo) && <img src={record.companyLogo || uiSettings.brandLogo} className="w-[100mm]" alt="Watermark" />}
        </div>
      );
      case 'footer': return <div className="w-full text-center py-4 border-t border-slate-100 pointer-events-none"><p className="text-[7px] font-bold text-slate-300 uppercase tracking-[0.5em]">{record.companyName || uiSettings.erpCompanyName} • Institutional Fidelity v2.4</p></div>;
      default: return null;
    }
  };

  const matrixSection = layout.sections.find(s => s.id === 'productMatrix');
  const pivotY = matrixSection?.y || 120;
  const matrixOrigHeight = matrixSection?.height || 50;
  const matrixBottom = pivotY + matrixOrigHeight;

  const topSections = layout.sections.filter(s => s.visible && s.id !== 'productMatrix' && s.id !== 'watermark' && s.id !== 'footer' && s.y < pivotY);
  const bottomSections = layout.sections.filter(s => s.visible && s.id !== 'productMatrix' && s.id !== 'watermark' && s.id !== 'footer' && s.y >= pivotY);
  const backgroundSections = layout.sections.filter(s => s.id === 'watermark' && s.visible);

  return (
    <div 
      id="a4-canvas-root"
      onPointerMove={onDragMove}
      onPointerUp={onDragEnd}
      className={cn(
        "relative bg-white mx-auto flex flex-col shadow-2xl touch-none", 
        layout.orientation === 'landscape' ? "w-[297mm]" : "w-[210mm]",
        isPickAndPlaceActive && "cursor-crosshair"
      )} 
      style={{ 
        minHeight: layout.orientation === 'landscape' ? '210mm' : '297mm',
        boxSizing: 'border-box',
        border: showBorder ? `${layout.pageBorderWidth || 1.5}px ${layout.pageBorderStyle || 'solid'} ${layout.pageBorderColor || '#0B3B73'}` : 'none'
      }}
    >
       {backgroundSections.map(s => (
         <div 
          key={s.id} 
          className={cn(
            "absolute inset-0 z-0",
            selectedElementId === s.id && "ring-2 ring-primary bg-primary/5"
          )}
          onPointerDown={(e) => onDragStart(s.id, e)}
         >
           {renderSection(s.id)}
         </div>
       ))}

       <div className="relative w-full shrink-0" style={{ height: `${pivotY}mm` }}>
          {topSections.map(s => (
            <div 
              key={s.id} 
              onPointerDown={(e) => onDragStart(s.id, e)}
              onClick={(e) => { e.stopPropagation(); onElementClick(s.id); }}
              className={cn(
                "absolute overflow-hidden p-1 z-10 transition-all select-none",
                selectedElementId === s.id ? "ring-2 ring-primary bg-primary/5" : "hover:ring-1 hover:ring-primary/40",
                isPickAndPlaceActive && "cursor-move",
                draggingId === s.id && "transition-none shadow-2xl scale-[1.02] z-50 ring-4 ring-primary bg-white opacity-80"
              )}
              style={{ 
                left: `${s.x}mm`, top: `${s.y}mm`, width: `${s.width}mm`, height: `${s.height || 10}mm`,
                ...getSectionStyles(s.id)
              }}
            >
              {renderSection(s.id)}
            </div>
          ))}
       </div>

       <div className="relative w-full flex-1 z-10">
          <div 
            onPointerDown={(e) => onDragStart('productMatrix', e)}
            onClick={(e) => { e.stopPropagation(); onElementClick('productMatrix'); }}
            className={cn(
              "mb-10 transition-all select-none relative",
              selectedElementId === 'productMatrix' ? "ring-2 ring-primary bg-primary/5" : "hover:ring-1 hover:ring-primary/40",
              draggingId === 'productMatrix' && "transition-none ring-4 ring-primary bg-white opacity-80"
            )}
            style={{ 
              left: `${matrixSection?.x || 10}mm`, 
              width: `${matrixSection?.width || 190}mm` 
            }}
          >
            {renderSection('productMatrix')}
          </div>
          
          <div className="relative">
            {bottomSections.map(s => (
              <div 
                key={s.id} 
                onPointerDown={(e) => onDragStart(s.id, e)}
                onClick={(e) => { e.stopPropagation(); onElementClick(s.id); }}
                className={cn(
                  "absolute overflow-hidden p-1 transition-all select-none",
                  selectedElementId === s.id ? "ring-2 ring-primary bg-primary/5" : "hover:ring-1 hover:ring-primary/40",
                  draggingId === s.id && "transition-none shadow-2xl scale-[1.02] z-50 ring-4 ring-primary bg-white opacity-80"
                )}
                style={{ 
                  left: `${s.x}mm`,
                  top: `${s.y - matrixBottom}mm`,
                  width: `${s.width}mm`, 
                  minHeight: `${s.height || 10}mm`,
                  ...getSectionStyles(s.id)
                }}
              >
                {renderSection(s.id)}
              </div>
            ))}
          </div>
       </div>

       {layout.sections.find(s => s.id === 'footer')?.visible && (
         <div 
           className={cn(
            "mt-auto z-10 transition-all select-none",
            selectedElementId === 'footer' ? "ring-2 ring-primary bg-primary/5" : "hover:ring-1 hover:ring-primary/40",
            draggingId === 'footer' && "transition-none ring-4 ring-primary bg-white opacity-80"
           )}
           onPointerDown={(e) => onDragStart('footer', e)}
           onClick={(e) => { e.stopPropagation(); onElementClick('footer'); }}
         >
           {renderSection('footer')}
         </div>
       )}

       {ghostElement && (
         <div 
           className="absolute border-2 border-primary border-dashed bg-primary/5 pointer-events-none z-[100] flex items-center justify-center"
           style={{ 
             left: `${ghostElement.x}mm`, 
             top: `${ghostElement.y}mm`, 
             width: '80mm', 
             height: '20mm',
             opacity: 0.6
           }}
         >
           <span className="text-[10px] font-black uppercase text-primary">{ghostElement.label}</span>
         </div>
       )}
    </div>
  );
};

export function DocumentTemplateManager({ 
  activeModule, uiSettings, onSaveLayout, onDeleteLayout, onPublishLayout, onActivateLayout 
}: { 
  activeModule: string, uiSettings: UISettings, onSaveLayout: (l: PrintLayout) => void, onDeleteLayout: (id: string) => void, onPublishLayout: (l: PrintLayout) => void, onActivateLayout: (l: PrintLayout) => void 
}) {
  const db = useFirestore();
  const { toast } = useToast();
  const [selectedDocType, setSelectedDocType] = useState('quotation');
  const [activeLayout, setActiveLayout] = useState<PrintLayout | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0.7);

  const [isPickAndPlaceActive, setIsPickAndPlaceActive] = useState(false);
  const [placementSectionId, setPlacementSectionId] = useState<string | null>(null);
  const [ghostElement, setGhostElement] = useState<{ x: number, y: number, label: string } | null>(null);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number, y: number } | null>(null);

  const collectionName = useMemo(() => {
    if (selectedDocType === 'order' || selectedDocType === 'timeline') return 'orders';
    return 'billing';
  }, [selectedDocType]);

  const previewQuery = useMemoFirebase(() => {
    let q = query(collection(db, collectionName), limit(5));
    if (collectionName === 'billing') {
      const typeStr = selectedDocType === 'invoice' ? 'invoice' : selectedDocType.toLowerCase().replace(' ', '_');
      q = query(collection(db, 'billing'), where('type', '==', typeStr), limit(5));
    }
    return q;
  }, [db, collectionName, selectedDocType]);

  const { data: previewRecords } = useCollection<any>(previewQuery);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  useEffect(() => {
    if (previewRecords && previewRecords.length > 0 && !selectedRecordId) {
      setSelectedRecordId(previewRecords[0].id);
    }
  }, [previewRecords, selectedRecordId]);

  const activeRecord = useMemo(() => 
    previewRecords?.find(r => r.id === selectedRecordId) || previewRecords?.[0] || {}, 
    [previewRecords, selectedRecordId]
  );

  useEffect(() => {
    const existing = uiSettings.allLayouts?.find(l => l.documentType === selectedDocType && l.isDraft);
    if (existing) {
      const existingIds = new Set(existing.sections.map(s => s.id));
      const missingSections = SECTION_LIBRARY
        .filter(lib => !existingIds.has(lib.id))
        .map((lib, idx) => ({
          id: lib.id,
          label: lib.label,
          x: 10, y: 10 + (idx * 20),
          width: lib.id === 'productMatrix' ? 190 : 80,
          height: lib.id === 'productMatrix' ? 100 : 20,
          fontSize: 10,
          fontWeight: 'normal',
          textAlign: 'left' as const,
          visible: false,
          locked: false,
          opacity: lib.id === 'watermark' ? 0.05 : 0
        }));

      if (missingSections.length > 0) {
        setActiveLayout({ ...existing, sections: [...existing.sections, ...missingSections] });
      } else {
        setActiveLayout(existing);
      }
    } else {
      setActiveLayout({
        id: `draft-${selectedDocType}-${Date.now()}`,
        name: `New ${selectedDocType} Layout`,
        documentType: selectedDocType,
        orientation: 'portrait',
        showPageBorder: true,
        pageBorderWidth: 1.5,
        pageBorderStyle: 'solid',
        pageBorderColor: '#0B3B73',
        sections: SECTION_LIBRARY.map((s, idx) => ({
          id: s.id,
          label: s.label,
          x: 10, y: 10 + (idx * 20),
          width: s.id === 'productMatrix' ? 190 : 80,
          height: s.id === 'productMatrix' ? 100 : 20,
          fontSize: 10,
          fontWeight: 'normal',
          textAlign: 'left' as const,
          visible: ['logo', 'companyInfo', 'title', 'docNumber', 'docDate', 'billTo', 'productMatrix', 'billingDetails', 'commercialTerms', 'bankDetails', 'signature', 'footer'].includes(s.id),
          locked: false,
          opacity: s.id === 'watermark' ? 0.05 : 0
        })),
        isPublished: false,
        isDraft: true,
        version: 1
      });
    }
  }, [selectedDocType, uiSettings.allLayouts]);

  const handleUpdateSection = useCallback((updates: Partial<LayoutElement>, targetId?: string) => {
    const elementId = targetId || selectedElementId;
    if (!activeLayout || !elementId) return;
    const updatedSections = activeLayout.sections.map(s => 
      s.id === elementId ? { ...s, ...updates } : s
    );
    setActiveLayout({ ...activeLayout, sections: updatedSections });
  }, [activeLayout, selectedElementId]);

  const calculateMMFromPixels = (clientX: number, clientY: number) => {
    const canvas = document.getElementById('a4-canvas-root');
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const pageWidthMM = activeLayout?.orientation === 'landscape' ? 297 : 210;
    const mmPerPixel = pageWidthMM / rect.width;
    const x = Math.round((clientX - rect.left) * mmPerPixel);
    const y = Math.round((clientY - rect.top) * mmPerPixel);
    return { x, y };
  };

  const handleDragStart = (id: string, e: React.PointerEvent) => {
    if (!isPickAndPlaceActive) return;
    e.stopPropagation();
    const section = activeLayout?.sections.find(s => s.id === id);
    if (!section || section.locked) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const { x, y } = calculateMMFromPixels(e.clientX, e.clientY);
    setDraggingId(id);
    setDragOffset({ x: x - section.x, y: y - section.y });
    setSelectedElementId(id);
  };

  const handleDragMove = (e: React.PointerEvent) => {
    if (!draggingId || !dragOffset || !activeLayout) return;
    const { x, y } = calculateMMFromPixels(e.clientX, e.clientY);
    const newX = x - dragOffset.x;
    const newY = y - dragOffset.y;
    const pageWidthMM = activeLayout.orientation === 'landscape' ? 297 : 210;
    const pageHeightMM = activeLayout.orientation === 'landscape' ? 210 : 297;
    const constrainedX = Math.max(0, Math.min(newX, pageWidthMM - 20));
    const constrainedY = Math.max(0, Math.min(newY, pageHeightMM - 10));
    handleUpdateSection({ x: constrainedX, y: constrainedY }, draggingId);
  };

  const handleDragEnd = (e: React.PointerEvent) => {
    if (!draggingId) return;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    setDraggingId(null);
    setDragOffset(null);
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (!isPickAndPlaceActive || !placementSectionId || draggingId) return;
    const { x, y } = calculateMMFromPixels(e.clientX, e.clientY);
    const section = SECTION_LIBRARY.find(s => s.id === placementSectionId);
    setGhostElement({ x, y, label: section?.label || 'Target Node' });
  };

  const handleCanvasClick = (e: React.MouseEvent) => {
    if (!isPickAndPlaceActive || !placementSectionId || draggingId) return;
    const { x, y } = calculateMMFromPixels(e.clientX, e.clientY);
    handleUpdateSection({ x, y, visible: true }, placementSectionId);
    setSelectedElementId(placementSectionId);
    setPlacementSectionId(null);
    setGhostElement(null);
    toast({ title: "Section Node Placed" });
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isPickAndPlaceActive || placementSectionId) {
          setIsPickAndPlaceActive(false);
          setPlacementSectionId(null);
          setGhostElement(null);
          setDraggingId(null);
          toast({ title: "Operation Aborted" });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPickAndPlaceActive, placementSectionId, toast]);

  const selectedElement = useMemo(() => 
    activeLayout?.sections.find(s => s.id === selectedElementId),
    [activeLayout, selectedElementId]
  );

  return (
    <div className="flex h-full w-full overflow-hidden animate-in fade-in duration-700">
      {/* COLUMN 1: SECTIONS NAVIGATOR */}
      <aside className="w-[200px] border-r border-slate-200 dark:border-border flex flex-col bg-slate-50/50 shrink-0 no-print">
        <div className="p-6 border-b border-slate-200 dark:border-border flex items-center justify-between">
          <h3 className="text-[10px] font-black uppercase text-slate-400 tracking-[0.3em]">Sections</h3>
        </div>
        <ScrollArea className="flex-1 p-4">
           <div className="space-y-2">
             {SECTION_LIBRARY.map(lib => {
               const s = activeLayout?.sections.find(sec => sec.id === lib.id);
               return (
                 <button 
                  key={lib.id}
                  onClick={() => {
                    if (isPickAndPlaceActive) {
                      setPlacementSectionId(lib.id);
                      toast({ title: "Identify Placement Node", description: `Click on A4 canvas to position ${lib.label}.` });
                    } else {
                      setSelectedElementId(lib.id);
                      if (s && !s.visible) handleUpdateSection({ visible: true }, lib.id);
                    }
                  }}
                  className={cn(
                    "w-full flex items-center justify-between p-3 rounded-xl transition-all group",
                    selectedElementId === lib.id ? "bg-white shadow-md ring-1 ring-slate-200" : "hover:bg-white/50",
                    placementSectionId === lib.id && "ring-2 ring-primary bg-primary/10 animate-pulse"
                  )}
                 >
                   <span className={cn("text-[9px] font-bold uppercase truncate", s?.visible ? "text-slate-900" : "text-slate-300")}>{lib.label}</span>
                   {s?.visible ? <CheckCircle2 className="h-3 w-3 text-emerald-500" /> : <Plus className="h-3 w-3 text-slate-300" />}
                 </button>
               );
             })}
           </div>
        </ScrollArea>
      </aside>

      {/* COLUMN 2: TOOLBAR & A4 CANVAS PREVIEW */}
      <div className="flex-1 flex flex-col bg-slate-100/50 relative overflow-hidden min-w-0">
        <header className="h-auto min-h-[52px] py-2.5 px-3 border-b border-slate-200 dark:border-border bg-white/80 backdrop-blur-md flex flex-nowrap items-center justify-between gap-2 shrink-0 z-40 no-print">
           <div className="flex items-center gap-2 flex-nowrap shrink-0">
              <Select value={selectedDocType} onValueChange={setSelectedDocType}>
                <SelectTrigger className="w-auto h-8 px-2.5 py-1.5 text-xs font-black uppercase rounded-lg border-slate-200 shrink-0 whitespace-nowrap"><SelectValue /></SelectTrigger>
                <SelectContent className="rounded-xl shadow-2xl">
                  {DOCUMENT_TYPES.map(t => <SelectItem key={t.toLowerCase().replace(' ', '_')} value={t.toLowerCase().replace(' ', '_')} className="text-xs font-bold uppercase py-2">{t}</SelectItem>)}
                </SelectContent>
              </Select>
              <div className="h-6 w-[1px] bg-slate-200 shrink-0" />
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg shrink-0">
                <Button variant="ghost" size="icon" className="h-7 w-7 rounded-md shrink-0" onClick={() => setZoom(Math.max(0.3, zoom - 0.1))}><ZoomOut className="h-4 w-4" /></Button>
                <span className="text-xs font-black w-8 text-center shrink-0">{Math.round(zoom * 100)}%</span>
                <Button variant="ghost" size="icon" className="h-7 w-7 rounded-md shrink-0" onClick={() => setZoom(Math.min(1.2, zoom + 0.1))}><ZoomIn className="h-4 w-4" /></Button>
              </div>
              <div className="h-6 w-[1px] bg-slate-200 shrink-0" />
              <Button 
                variant="outline" 
                size="sm" 
                className={cn(
                  "h-8 px-2.5 py-1.5 rounded-lg font-black uppercase text-xs tracking-widest gap-2 transition-all shrink-0 whitespace-nowrap",
                  isPickAndPlaceActive ? "bg-primary text-white border-primary shadow-lg shadow-primary/20" : "bg-white text-slate-500 border-slate-200"
                )}
                onClick={() => {
                  setIsPickAndPlaceActive(!isPickAndPlaceActive);
                  setPlacementSectionId(null);
                  setGhostElement(null);
                  setDraggingId(null);
                  if (!isPickAndPlaceActive) toast({ title: "Pick & Place Enabled" });
                }}
              >
                <MousePointer2 className={cn("h-4 w-4", isPickAndPlaceActive && "animate-pulse")} /> PICK & PLACE
              </Button>
           </div>
           <div className="flex items-center gap-2 flex-nowrap min-w-0">
              <Select value={selectedRecordId || ''} onValueChange={setSelectedRecordId}>
                <SelectTrigger className="min-w-0 max-w-[220px] h-8 px-2.5 py-1.5 text-xs font-black uppercase rounded-lg bg-primary/5 border-primary/20 text-primary shrink-0 whitespace-nowrap">
                  <div className="flex items-center gap-2 max-w-full overflow-hidden">
                    <Zap className="h-3 w-3 shrink-0" />
                    <div className="truncate"><SelectValue placeholder="Live Data Sync" /></div>
                  </div>
                </SelectTrigger>
                <SelectContent className="rounded-xl shadow-2xl">
                  {previewRecords?.map(r => <SelectItem key={r.id} value={r.id} className="text-xs font-bold uppercase py-2">#{r.number || r.id} - {r.customerName || r.customer}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button size="sm" className="h-8 px-4 py-1.5 bg-slate-900 text-white rounded-lg font-black text-xs uppercase tracking-widest shadow-lg shrink-0 whitespace-nowrap" onClick={() => activeLayout && onSaveLayout(activeLayout)}>Save Draft</Button>
           </div>
        </header>

        <ScrollArea className="flex-1 p-12 print:p-0">
          <div 
            className="min-w-fit flex justify-center"
            onMouseMove={handleCanvasMouseMove}
            onClick={handleCanvasClick}
          >
            {activeLayout && (
              <div 
                className="print-matrix animate-in zoom-in-95 duration-500 shadow-2xl" 
                style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
              >
                <DynamicA4Renderer 
                  record={activeRecord} 
                  layout={activeLayout} 
                  uiSettings={uiSettings} 
                  selectedElementId={selectedElementId}
                  onElementClick={(id) => setSelectedElementId(id)}
                  isPickAndPlaceActive={isPickAndPlaceActive}
                  ghostElement={ghostElement}
                  onDragStart={handleDragStart}
                  onDragMove={handleDragMove}
                  onDragEnd={handleDragEnd}
                  draggingId={draggingId}
                />
              </div>
            )}
          </div>
        </ScrollArea>
      </div>

      {/* COLUMN 3: PROPERTIES PANEL */}
      <aside className="w-72 border-l border-slate-200 dark:border-border bg-white flex flex-col shrink-0 no-print z-50 shadow-xl">
        <div className="p-6 border-b border-slate-200 dark:border-border flex items-center justify-between">
          <h3 className="text-[10px] font-black uppercase text-slate-400 tracking-[0.3em]">Properties</h3>
          {selectedElement && <Badge className="bg-primary text-white border-none text-[8px] font-bold uppercase">{selectedElement.id}</Badge>}
        </div>
        <ScrollArea className="flex-1">
          <div className="p-6 space-y-10">
            {/* 1. PAGE BORDER HUB */}
            <div className="space-y-6">
               <div className="flex items-center gap-3 border-l-4 border-slate-900 pl-4">
                  <Layout className="h-4 w-4 text-slate-900" />
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-900">Page Protocol</h4>
               </div>
               <div className="space-y-6 pt-2">
                  <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100">
                    <span className="text-[9px] font-black uppercase text-slate-500">Outer Border</span>
                    <Switch 
                      checked={activeLayout?.showPageBorder !== false} 
                      onCheckedChange={(v) => setActiveLayout(prev => prev ? { ...prev, showPageBorder: v } : null)} 
                      className="scale-90"
                    />
                  </div>
                  
                  {activeLayout?.showPageBorder !== false && (
                    <div className="space-y-6 animate-in slide-in-from-top-2 duration-300">
                       <div className="space-y-2">
                          <Label className="text-[8px] font-black uppercase text-slate-400">Thickness (Size)</Label>
                          <Select 
                            value={(activeLayout?.pageBorderWidth || 1.5).toString()} 
                            onValueChange={(v) => setActiveLayout(prev => prev ? { ...prev, pageBorderWidth: parseFloat(v) } : null)}
                          >
                             <SelectTrigger className="h-10 text-[10px] font-bold uppercase"><SelectValue /></SelectTrigger>
                             <SelectContent className="rounded-xl shadow-xl">
                                <SelectItem value="1" className="text-[10px] font-bold uppercase">1px (Thin)</SelectItem>
                                <SelectItem value="1.5" className="text-[10px] font-bold uppercase">1.5px (Standard)</SelectItem>
                                <SelectItem value="2" className="text-[10px] font-bold uppercase">2px (Medium)</SelectItem>
                                <SelectItem value="3" className="text-[10px] font-bold uppercase">3px (Thick)</SelectItem>
                             </SelectContent>
                          </Select>
                       </div>

                       <div className="space-y-2">
                          <Label className="text-[8px] font-black uppercase text-slate-400">Design Style</Label>
                          <Select 
                            value={activeLayout?.pageBorderStyle || 'solid'} 
                            onValueChange={(v: any) => setActiveLayout(prev => prev ? { ...prev, pageBorderStyle: v } : null)}
                          >
                             <SelectTrigger className="h-10 text-[10px] font-bold uppercase"><SelectValue /></SelectTrigger>
                             <SelectContent className="rounded-xl shadow-xl">
                                {BORDER_STYLES.map(s => <SelectItem key={s.value} value={s.value} className="text-[10px] font-bold uppercase">{s.label}</SelectItem>)}
                             </SelectContent>
                          </Select>
                       </div>

                       <div className="space-y-2">
                          <Label className="text-[8px] font-black uppercase text-slate-400">Border Color Node</Label>
                          <Select 
                            value={activeLayout?.pageBorderColor || '#0B3B73'} 
                            onValueChange={(v) => setActiveLayout(prev => prev ? { ...prev, pageBorderColor: v } : null)}
                          >
                             <SelectTrigger className="h-10 text-[10px] font-bold uppercase"><SelectValue /></SelectTrigger>
                             <SelectContent className="rounded-xl shadow-xl">
                                {BORDER_COLORS.map(c => (
                                  <SelectItem key={c.value} value={c.value} className="text-[10px] font-bold uppercase">
                                     <div className="flex items-center gap-3">
                                        <div className="h-3 w-3 rounded-full border border-slate-100" style={{ backgroundColor: c.value }} />
                                        {c.label}
                                     </div>
                                  </SelectItem>
                                ))}
                             </SelectContent>
                          </Select>
                       </div>
                    </div>
                  )}
               </div>
            </div>

            {selectedElement ? (
              <div className="space-y-10 animate-in fade-in duration-300">
                <div className="space-y-4">
                  <div className="flex items-center gap-3 border-l-4 border-primary pl-4">
                     <Settings2 className="h-4 w-4 text-primary" />
                     <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-900">Transform</h4>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5"><span className="text-[8px] font-bold text-slate-400">X-POS</span><Input type="number" className="h-9 text-xs" value={selectedElement.x} onChange={e => handleUpdateSection({ x: Number(e.target.value) })} /></div>
                    <div className="space-y-1.5"><span className="text-[8px] font-bold text-slate-400">Y-POS</span><Input type="number" className="h-9 text-xs" value={selectedElement.y} onChange={e => handleUpdateSection({ y: Number(e.target.value) })} /></div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5"><span className="text-[8px] font-bold text-slate-400">WIDTH</span><Input type="number" className="h-9 text-xs" value={selectedElement.width} onChange={e => handleUpdateSection({ width: Number(e.target.value) })} /></div>
                    <div className="space-y-1.5"><span className="text-[8px] font-bold text-slate-400">HEIGHT</span><Input type="number" className="h-9 text-xs" value={selectedElement.height} onChange={e => handleUpdateSection({ height: Number(e.target.value) })} /></div>
                  </div>
                </div>

                <div className="space-y-4 pt-6 border-t border-slate-100">
                  <div className="flex items-center gap-3 border-l-4 border-emerald-600 pl-4">
                     <Type className="h-4 w-4 text-emerald-600" />
                     <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-900">Typography</h4>
                  </div>
                  <div className="space-y-4">
                     <div className="space-y-1.5">
                        <span className="text-[8px] font-bold text-slate-400">FONT FAMILY</span>
                        <Select value={selectedElement.fontFamily || 'Inter'} onValueChange={v => handleUpdateSection({ fontFamily: v })}>
                          <SelectTrigger className="h-9 text-[10px] font-bold uppercase"><SelectValue /></SelectTrigger>
                          <SelectContent className="rounded-xl shadow-2xl">
                            {FONT_FAMILIES.map(f => <SelectItem key={f.value} value={f.value} className="text-[10px] font-bold uppercase" style={{ fontFamily: f.value }}>{f.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                     </div>
                     <div className="flex items-center justify-between gap-4">
                        <div className="space-y-1.5 flex-1">
                          <span className="text-[8px] font-bold text-slate-400">FONT SIZE (PT)</span>
                          <div className="flex items-center gap-2 bg-slate-50 p-1 rounded-lg">
                             <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleUpdateSection({ fontSize: Math.max(6, (selectedElement.fontSize || 10) - 1) })}><Minus className="h-3 w-3" /></Button>
                             <Input type="number" className="h-7 border-none bg-transparent text-center font-black text-xs" value={selectedElement.fontSize} onChange={e => handleUpdateSection({ fontSize: Number(e.target.value) })} />
                             <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleUpdateSection({ fontSize: Math.min(36, (selectedElement.fontSize || 10) + 1) })}><Plus className="h-3 w-3" /></Button>
                          </div>
                        </div>
                     </div>
                     <div className="grid grid-cols-2 gap-2">
                        <Button variant="outline" size="sm" className={cn("h-9 rounded-lg font-black text-[8px]", selectedElement.fontWeight === 'bold' ? "bg-slate-900 text-white" : "text-slate-400")} onClick={() => handleUpdateSection({ fontWeight: selectedElement.fontWeight === 'bold' ? 'normal' : 'bold' })}>BOLD</Button>
                        <Button variant="outline" size="sm" className={cn("h-9 rounded-lg font-black text-[8px]", selectedElement.fontStyle === 'italic' ? "bg-slate-900 text-white" : "text-slate-400")} onClick={() => handleUpdateSection({ fontStyle: selectedElement.fontStyle === 'italic' ? 'normal' : 'italic' })}>ITALIC</Button>
                     </div>
                  </div>
                </div>
                
                <div className="space-y-4 pt-6 border-t border-slate-100">
                   <Label className="text-[9px] font-black uppercase text-slate-400">Background Transparency</Label>
                   <Slider value={[Math.round((selectedElement.opacity || 0) * 100)]} onValueChange={([v]) => handleUpdateSection({ opacity: v / 100 })} max={100} step={1} />
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-20 text-center opacity-30 gap-4">
                 <ShieldAlert className="h-10 w-10 text-slate-300" />
                 <p className="text-[9px] font-bold uppercase tracking-widest leading-relaxed">Select a section node on the canvas <br />to modify technical properties.</p>
              </div>
            )}
          </div>
        </ScrollArea>
      </aside>
    </div>
  );
}

"use client";

import { useState, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { 
  ChevronLeft, 
  ChevronRight, 
  LayoutGrid,
  ChevronDown,
  ChevronRight as ChevronRightIcon,
  Calendar as CalendarIcon,
  CircleDot,
  FileDown,
  X,
  Eye,
  Check,
  Palette,
  Loader2
} from 'lucide-react';
import { cn, erpRecoveryProtocol } from '@/lib/utils';
import { Order, UISettings, PrintLayout } from '@/lib/types';
import { 
  format, 
  addMonths, 
  subMonths, 
  startOfMonth, 
  endOfMonth, 
  eachDayOfInterval, 
  isToday, 
  differenceInDays,
  startOfDay,
  startOfWeek,
  endOfWeek,
  addWeeks,
  subWeeks,
  isValid,
  eachWeekOfInterval,
  parseISO
} from 'date-fns';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from '@/hooks/use-toast';

interface ProductionGanttProps {
  orders: Order[];
  uiSettings?: UISettings;
  searchTerm?: string;
  onNavigateToSchedule?: () => void;
  onNavigateToOperations?: (orderId: string) => void;
}

type ViewMode = 'month' | 'week';

export function ProductionGantt({ orders, uiSettings, onNavigateToOperations }: ProductionGanttProps) {
  const { toast } = useToast();
  const [currentDate, setCurrentDate] = useState(() => startOfMonth(new Date())); 
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [selectedOrderId, setSelectedOrderId] = useState<string>('all');
  const [expandedOrders, setExpandedOrders] = useState<Record<string, boolean>>({});
  const [isExporting, setIsExporting] = useState(false);

  const filteredOrders = useMemo(() => {
    return selectedOrderId === 'all' ? orders : orders.filter(o => o.id === selectedOrderId);
  }, [orders, selectedOrderId]);

  const timelineInterval = useMemo(() => {
    const start = viewMode === 'month' ? startOfMonth(currentDate) : startOfWeek(currentDate, { weekStartsOn: 1 });
    const end = viewMode === 'month' ? endOfMonth(currentDate) : endOfWeek(currentDate, { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [currentDate, viewMode]);

  const parseDate = (dateStr?: string) => {
    if (!dateStr) return null;
    if (/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(dateStr)) {
      const [d, m, y] = dateStr.split('.').map(Number);
      return startOfDay(new Date(y, m - 1, d));
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      const [y, m, d] = dateStr.split('-').map(Number);
      return startOfDay(new Date(y, m - 1, d));
    }
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? null : startOfDay(d);
  };

  const getBarStyles = (startStr?: string, endStr?: string) => {
    const start = parseDate(startStr);
    const end = parseDate(endStr);
    if (!start || !end) return null;
    const timelineStart = startOfDay(timelineInterval[0]);
    const timelineEnd = startOfDay(timelineInterval[timelineInterval.length - 1]);
    if (end < timelineStart || start > timelineEnd) return null;
    const visibleStart = start < timelineStart ? timelineStart : start;
    const visibleEnd = end > timelineEnd ? timelineEnd : end;
    const offsetDays = differenceInDays(visibleStart, timelineStart);
    const durationDays = differenceInDays(visibleEnd, visibleStart) + 1;
    const totalDays = timelineInterval.length;
    return { left: `${(offsetDays / totalDays) * 100}%`, width: `${(durationDays / totalDays) * 100}%` };
  };

  const todayMarkerStyle = useMemo(() => {
    const today = startOfDay(new Date());
    const timelineStart = startOfDay(timelineInterval[0]);
    const timelineEnd = startOfDay(timelineInterval[timelineInterval.length - 1]);
    if (today < timelineStart || today > timelineEnd) return { display: 'none' };
    const offsetDays = differenceInDays(today, timelineStart);
    const totalDays = timelineInterval.length;
    return { left: `${(offsetDays / totalDays) * 100}%` };
  }, [timelineInterval]);

  const handlePrev = () => setCurrentDate(prev => viewMode === 'month' ? subMonths(prev, 1) : subWeeks(prev, 1));
  const handleNext = () => setCurrentDate(prev => viewMode === 'month' ? addMonths(prev, 1) : addWeeks(prev, 1));

  /**
   * Institutional PDF Dispatch Protocol
   * Triggers the native browser print matrix for high-fidelity export.
   */
  const handlePrintProtocol = async () => {
    setIsExporting(true);
    try {
      // Small temporal synchronization for DOM stability
      await new Promise(resolve => setTimeout(resolve, 300));
      window.print();
      toast({ title: "Print Matrix Initialized" });
    } catch (err: any) {
      console.error('[TIMELINE_PRINT_ERROR]', err);
      alert('Institutional Print Failure: ' + (err?.message || 'Check browser permissions.'));
    } finally {
      setIsExporting(false);
      erpRecoveryProtocol();
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-50/30 animate-in fade-in duration-500 overflow-hidden font-body timeline-print-area">
      {/* High-Fidelity Header Nodes */}
      <header className="flex flex-col md:flex-row border-b border-slate-200/60 items-center justify-between px-6 py-4 md:h-16 shrink-0 z-40 bg-white/80 backdrop-blur-md gap-6 no-print">
        <div className="flex flex-wrap items-center gap-4 w-full md:w-auto">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-primary/10 rounded-lg"><LayoutGrid className="h-4 w-4 text-primary" /></div>
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">Production Timeline</h2>
          </div>
          <Select value={selectedOrderId} onValueChange={setSelectedOrderId}>
            <SelectTrigger className="w-[150px] md:w-[200px] h-9 bg-white border-slate-200 text-[10px] font-bold uppercase rounded-xl">
              <SelectValue placeholder="Focus Order" />
            </SelectTrigger>
            <SelectContent className="rounded-xl shadow-2xl">
              <SelectItem value="all" className="text-[10px] font-bold">ALL PROJECTS</SelectItem>
              {orders.map(order => (<SelectItem key={order.id} value={order.id} className="text-[10px] font-bold uppercase">#{order.id}</SelectItem>))}
            </SelectContent>
          </Select>
          <Button 
            disabled={isExporting}
            className="h-9 rounded-xl bg-[#001F3D] hover:bg-black text-white font-bold uppercase text-[9px] px-6 shadow-lg flex gap-2" 
            onClick={handlePrintProtocol}
          >
            {isExporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
            GENERATE PDF
          </Button>
        </div>

        <div className="flex items-center gap-4 w-full md:w-auto justify-between">
          <div className="flex bg-slate-100 p-1 rounded-xl">
            <button onClick={() => setViewMode('month')} className={cn("h-7 px-4 text-[9px] font-bold uppercase rounded-lg transition-all", viewMode === 'month' ? "bg-white text-primary shadow-sm" : "text-slate-500")}>Month</button>
            <button onClick={() => setViewMode('week')} className={cn("h-7 px-4 text-[9px] font-bold uppercase rounded-lg transition-all", viewMode === 'week' ? "bg-white text-primary shadow-sm" : "text-slate-500")}>Week</button>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full" onClick={handlePrev}><ChevronLeft className="h-4 w-4" /></Button>
            <span className="text-[10px] font-bold text-slate-700 uppercase min-w-[120px] text-center tracking-widest">{viewMode === 'month' ? format(currentDate, 'MMMM yyyy') : `Week ${format(currentDate, 'w')}`}</span>
            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full" onClick={handleNext}><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      </header>

      {/* PRINT-ONLY HEADER */}
      <div className="hidden print:block mb-8 shrink-0">
         <div className="flex justify-between items-end border-b-2 border-[#001F3D] pb-4">
            <div>
              <h1 className="text-2xl font-display font-black text-[#001F3D] uppercase tracking-tight">Production Execution Timeline</h1>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.3em] mt-1">{viewMode === 'month' ? format(currentDate, 'MMMM yyyy') : `Week ${format(currentDate, 'w')}, ${format(currentDate, 'yyyy')}`}</p>
            </div>
            <div className="text-right">
               <Badge className="bg-slate-900 text-white border-none rounded-none text-[8px] font-black uppercase px-4 py-1.5">
                  Filter: {selectedOrderId === 'all' ? 'ALL_PROJECT_THREADS' : `WO_#${selectedOrderId}`}
               </Badge>
            </div>
         </div>
      </div>

      {/* Main Timeline Matrix */}
      <div className="flex-1 flex overflow-hidden">
        {/* Hierarchical Project Labels */}
        <div className="w-48 md:w-[300px] bg-white border-r border-slate-200/60 flex flex-col shrink-0 z-30 shadow-sm print:shadow-none">
          <div className="h-10 border-b border-slate-100 flex items-center px-5 bg-slate-50/50">
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Project Hierarchy</span>
          </div>
          <ScrollArea className="flex-1">
            <div className="py-2">
              {filteredOrders.map(order => (
                <div key={order.id} className="timeline-row">
                  <div 
                    className={cn(
                      "h-11 flex items-center px-3 md:px-5 hover:bg-slate-50 cursor-pointer border-b border-slate-50 group",
                      expandedOrders[order.id] && "bg-slate-50/50"
                    )} 
                    onClick={() => setExpandedOrders(prev => ({ ...prev, [order.id]: !prev[order.id] }))}
                  >
                    <div className="w-5 h-5 flex items-center justify-center mr-2 md:mr-3 no-print">
                      {expandedOrders[order.id] ? <ChevronDown className="h-3.5 w-3.5 text-primary" /> : <ChevronRightIcon className="h-3.5 w-3.5 text-slate-300" />}
                    </div>
                    <span className="text-[9px] md:text-[11px] font-bold text-slate-800 truncate flex-1 uppercase">#{order.id} - {order.customer}</span>
                    <Badge variant="outline" className="text-[8px] font-bold border-slate-200 text-slate-400 no-print">{order.progress || 0}%</Badge>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        </div>

        {/* Temporal Grid Canvas */}
        <div className="flex-1 flex flex-col relative bg-white overflow-hidden">
          {/* Day/Date Axis */}
          <div className="h-10 border-b border-slate-200/60 flex bg-slate-50/80 sticky top-0 z-30">
            {timelineInterval.map((day, idx) => (
              <div key={idx} className={cn("flex-1 border-r border-slate-200/40 flex flex-col items-center justify-center min-w-0", isToday(day) && "bg-primary/5 border-primary/20")}>
                <span className="text-[7px] font-bold uppercase text-slate-400">{format(day, 'EE')}</span>
                <span className={cn("text-[9px] md:text-[10px] font-bold", isToday(day) ? "text-primary" : "text-slate-600")}>{format(day, 'd')}</span>
              </div>
            ))}
          </div>

          <ScrollArea className="flex-1">
            <div className="relative h-full min-h-full">
              {/* Grid Background Layers */}
              <div className="absolute inset-0 flex pointer-events-none">
                {timelineInterval.map((_, idx) => (<div key={idx} className="flex-1 border-r border-slate-100/50" />))}
              </div>

              {/* Real-time Today Pointer */}
              <div className="absolute top-0 bottom-0 w-px border-l-2 border-dashed border-primary z-20 pointer-events-none no-print" style={todayMarkerStyle}>
                 <div className="absolute top-0 -left-1.5 w-3 h-3 bg-primary rounded-full shadow-[0_0_12px_rgba(var(--primary),0.6)]" />
              </div>

              {/* Visual Thread Bars */}
              <div className="py-3">
                {filteredOrders.map(order => {
                  const orderBar = getBarStyles(order.startDate, order.endDate);
                  return (
                    <div key={order.id} className="h-11 flex items-center relative timeline-row">
                      {orderBar && (
                        <div className="absolute flex items-center z-10" style={orderBar}>
                          <div 
                            className="h-7 w-full rounded-xl bg-[#001F3D] shadow-lg flex items-center px-3 cursor-pointer hover:scale-[1.01] transition-transform print:shadow-none" 
                            onClick={() => onNavigateToOperations?.(order.id)}
                          >
                            <span className="text-[8px] md:text-[9px] font-bold text-white uppercase truncate">WO #{order.id} — {order.customer}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <ScrollBar orientation="horizontal" className="no-print" />
          </ScrollArea>
        </div>
      </div>
      
      {/* PRINT-ONLY FOOTER */}
      <footer className="hidden print:flex items-center justify-between pt-6 border-t-2 border-slate-100 mt-auto shrink-0">
         <p className="text-[8px] font-bold text-slate-300 uppercase tracking-[0.5em]">DATUM AXIS TECHNOLOGIES • Institutional Fidelity Matrix v2.4</p>
         <p className="text-[8px] font-bold text-slate-400 uppercase">Released: {new Date().toLocaleString()}</p>
      </footer>
    </div>
  );
}
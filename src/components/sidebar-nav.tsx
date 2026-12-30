
"use client";

import { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import { ViewType, PermissionLevel, Order } from '@/lib/types';
import { 
  LayoutDashboard, 
  Cpu,
  Users,
  Calendar,
  Layers,
  Truck,
  ShoppingCart,
  Settings,
  CreditCard,
  ClipboardList,
  Box,
  Boxes,
  LineChart,
  ShieldCheck,
  LayoutGrid,
  BrainCircuit,
  Factory,
  Kanban,
  GraduationCap,
  ChevronDown,
  Briefcase,
  Contact,
  PackageCheck,
  Printer,
  ChevronRight,
  FileText,
  UserCheck,
  History,
  FileBarChart,
  Building2,
  Receipt,
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  Bell,
  FileCheck,
  Shield,
  Lock,
  Target,
  Activity,
  Zap,
  MessageCircleMore,
  Star,
  Archive,
  MousePointer2,
  CheckCircle2
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';

interface SidebarNavProps {
  currentView: ViewType;
  onViewChange: (view: ViewType) => void;
  permissions?: Record<string, PermissionLevel>;
  isSlim?: boolean;
  customTitles?: Record<string, string>;
  userRole?: string;
  brandLogo?: string;
  logoSize?: number;
  isMobile?: boolean;
}

export function SidebarNav({ 
  currentView, 
  onViewChange, 
  permissions = {}, 
  isSlim = false, 
  customTitles = {}, 
  userRole, 
  brandLogo = '',
  logoSize = 32,
  isMobile = false
}: SidebarNavProps) {
  const [mounted, setMounted] = useState(false);
  const db = useFirestore();

  useEffect(() => {
    setMounted(true);
  }, []);

  // PENDING COUNTS HUB
  const requestsQuery = useMemoFirebase(() => {
    if (!db) return null;
    return query(collection(db, 'work_order_requests'), where('approvalStatus', '==', 'PENDING'));
  }, [db]);
  
  const reworkQuery = useMemoFirebase(() => {
    if (!db) return null;
    return query(collection(db, 'orders'), where('reworkApprovalStatus', '==', 'PENDING'));
  }, [db]);

  const { data: pendingRequests } = useCollection<any>(requestsQuery);
  const { data: pendingReworks } = useCollection<Order>(reworkQuery);

  const totalPendingApprovals = (pendingRequests?.length || 0) + (pendingReworks?.length || 0);

  const menuSections = useMemo(() => {
    const isMasterAdmin = String(userRole || '').toUpperCase().includes('ADMIN');

    const sections = [
      {
        name: 'COMMAND CENTER',
        mobileVisible: true,
        items: [
          { id: 'overview', icon: LayoutDashboard, label: 'Dashboard' },
          { id: 'analytics', icon: LineChart, label: 'Analytics', mobileHidden: true },
          { id: 'activity', icon: Activity, label: 'Performance Hub' },
          { id: 'sqcdp', icon: Target, label: 'Quality Metrics' },
        ]
      },
      {
        name: 'FINANCIAL HUB',
        mobileVisible: true,
        items: [
          { id: 'institutional-intelligence', icon: Landmark, label: 'Institutional Intelligence' },
          { id: 'operational-quick-links', icon: Zap, label: 'Operational Quick Links' },
          { id: 'customer-master', icon: Building2, label: 'Customers' },
          { id: 'vendor-master', icon: Truck, label: 'Vendors' },
          { id: 'product-master', icon: Box, label: 'Products' },
          { id: 'payments', icon: Landmark, label: 'Payments' },
        ]
      },
      {
        name: 'MESSAGING',
        mobileVisible: true,
        items: [
          { id: 'messages', icon: MessageCircleMore, label: 'Inbox', badge: '0/13' },
          { id: 'messages-important', icon: Star, label: 'Important' },
          { id: 'messages-archived', icon: Archive, label: 'Archived' },
        ]
      },
      {
        name: 'PRODUCTION HUB',
        mobileVisible: true,
        items: [
          { id: 'orders', icon: ShoppingCart, label: 'Work Orders' },
          { id: 'completed-orders', icon: CheckCircle2, label: 'Completed Orders' },
          { id: 'wo-approvals', icon: UserCheck, label: 'WO Approvals', badge: totalPendingApprovals > 0 ? totalPendingApprovals.toString() : undefined, masterOnly: true },
          { id: 'operations', icon: Layers, label: 'Work Order Planner' },
          { id: 'production-planner', icon: Factory, label: 'Production Planner', mobileHidden: true },
          { id: 'gantt', icon: Calendar, label: 'Timeline', mobileHidden: true },
          { id: 'quality', icon: ShieldCheck, label: 'Quality' },
          { id: 'inventory', icon: Boxes, label: 'Inventory' },
          { id: 'work-log', icon: ClipboardList, label: 'Work Logs' },
        ]
      },
      {
        name: 'RESOURCE HUB',
        mobileVisible: true,
        items: [
          { id: 'machine-utilization', icon: Cpu, label: 'Assets', mobileHidden: true },
          { id: 'my-portal', icon: Contact, label: 'Self Service' },
          { id: 'hr', icon: Briefcase, label: 'HR Admin', mobileHidden: true },
        ]
      },
      {
        name: 'ADMINISTRATION',
        mobileVisible: false,
        items: [
          { id: 'experience-studio', icon: MousePointer2, label: 'Experience Studio' },
          { id: 'users', icon: Users, label: 'User Ledger' },
          { id: 'user-logs', icon: History, label: 'User Logs', masterOnly: true },
          { id: 'print-templates', icon: Printer, label: 'Designer' },
          { id: 'settings', icon: Settings, label: 'Configuration' },
        ]
      },
      {
        name: 'STRATEGIC HUB',
        mobileVisible: false,
        items: [
          { id: 'smart-quote', icon: BrainCircuit, label: 'AI Quoting' },
          { id: 'strategy-hub', icon: Target, label: 'Strategy Hub' },
        ]
      }
    ];

    return sections
      .filter(section => !isMobile || section.mobileVisible)
      .map(section => ({
        ...section,
        items: section.items.filter(item => {
          if (item.masterOnly && !isMasterAdmin) return false;
          if (isMobile && item.mobileHidden) return false;
          if (isMasterAdmin) return true;
          const level = permissions[item.id];
          if (level === 'none') return false;
          if (['my-portal', 'overview', 'financial-hub', 'institutional-intelligence', 'operational-quick-links', 'messages', 'messages-important', 'messages-archived'].includes(item.id)) return true;
          return level && level !== 'none';
        })
      }))
      .filter(section => section.items.length > 0);
  }, [permissions, userRole, isMobile, totalPendingApprovals]);

  if (!mounted) return <div className="bg-[#1E293B] h-full w-full" />;

  return (
    <div className={cn(
      "bg-[#1E293B] h-full flex flex-col border-r border-white/5 transition-all duration-300",
      isSlim ? "w-20" : "w-full lg:w-64"
    )}>
      <div className={cn(
        "p-6 flex items-center gap-3 shrink-0 border-b border-white/5",
        isSlim && "justify-center"
      )}>
        <div className="relative rounded-none bg-white p-1" style={{ width: logoSize + 4, height: logoSize + 4 }}>
          {brandLogo ? (
            <Image src={brandLogo} alt="Logo" fill className="object-contain rounded-none" />
          ) : (
            <div className="w-full h-full bg-slate-100 flex items-center justify-center rounded-none">
              <Box className="h-4 w-4 text-slate-400" />
            </div>
          )}
        </div>
        {(!isSlim || isMobile) && (
          <div className="flex flex-col">
            <span className="text-white font-bold text-[10px] md:text-xs tracking-tight uppercase leading-tight">DATUM AXIS <br /> <span className="text-white/60">TECHNOLOGIES</span></span>
            <span className="text-slate-400 text-[7px] font-bold uppercase tracking-widest mt-1 opacity-60">From Reference to Reality.</span>
          </div>
        )}
      </div>

      <ScrollArea className="flex-1 w-full">
        <div className="p-4 space-y-8 pb-20">
          {menuSections.map((section) => (
            <div key={section.name} className="space-y-2">
              {(!isSlim || isMobile) && (
                <div className="px-3 py-2 flex items-center justify-between group cursor-pointer">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">{section.name}</span>
                  <ChevronDown className="h-3 w-3 text-slate-600 opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              )}
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon || Box;
                  const isActive = currentView === item.id;
                  
                  return (
                    <TooltipProvider key={item.id} delayDuration={0}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            onClick={() => onViewChange(item.id as ViewType)}
                            className={cn(
                              "w-full flex items-center justify-between px-3 h-10 rounded-none transition-all group relative",
                              isActive 
                                ? "bg-blue-600 text-white font-semibold shadow-lg shadow-blue-900/20" 
                                : "text-slate-400 hover:bg-white/5 hover:text-white"
                            )}
                          >
                            <div className="flex items-center gap-3">
                              <Icon className={cn("h-4 w-4 shrink-0", isActive ? "text-white" : "text-slate-500 group-hover:text-slate-300")} />
                              {(!isSlim || isMobile) && <span className="text-[11px] font-medium tracking-wide truncate">{customTitles[item.id] || item.label}</span>}
                            </div>
                            {(item as any).badge && !isSlim && (
                              <Badge className={cn("border-none text-[8px] font-black h-4 px-1.5 rounded-none", item.id === 'wo-approvals' ? "bg-amber-500 text-white" : "bg-amber-50 text-[#001F3D]")}>
                                {(item as any).badge}
                              </Badge>
                            )}
                          </button>
                        </TooltipTrigger>
                        {isSlim && !isMobile && <TooltipContent side="right" className="bg-slate-900 text-white border-none text-[10px] font-bold uppercase rounded-none">{item.label}</TooltipContent>}
                      </Tooltip>
                    </TooltipProvider>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}

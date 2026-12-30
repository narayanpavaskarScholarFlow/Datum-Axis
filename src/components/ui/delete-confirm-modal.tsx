"use client";

import React from 'react';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DeleteConfirmModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  itemName?: string;
  message?: string;
  onConfirm: () => void;
  isLoading?: boolean;
}

/**
 * Reusable Deletion Safety Node
 * Matches Datum Axis Technologies Industrial Theme (Signal Red & Deep Navy)
 */
export function DeleteConfirmModal({
  open,
  onOpenChange,
  title = "Confirm Deletion",
  itemName,
  message = "Are you sure you want to permanently delete this entry? This action cannot be undone.",
  onConfirm,
  isLoading = false
}: DeleteConfirmModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white border-none shadow-2xl p-0 overflow-hidden rounded-none">
        <DialogHeader className="p-8 bg-[#E10600] text-white flex flex-row items-center gap-4 shrink-0">
          <div className="p-3 bg-white/20 rounded-xl">
            <AlertTriangle className="h-8 w-8 text-white" />
          </div>
          <div>
            <DialogTitle className="text-2xl font-display font-black uppercase tracking-tight leading-none">
              {title}
            </DialogTitle>
            <DialogDescription className="text-white/60 font-bold uppercase text-[8px] tracking-[0.2em] mt-2">
              Institutional Data Protection Protocol
            </DialogDescription>
          </div>
          <button 
            type="button" 
            onClick={() => onOpenChange(false)} 
            className="ml-auto text-white/40 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </DialogHeader>

        <div className="p-10 space-y-6">
          <div className="space-y-4">
            {itemName && (
              <div className="p-5 bg-slate-50 border border-slate-100 rounded-none">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Target Identity</p>
                <p className="text-sm font-black text-[#001F3D] uppercase truncate">{itemName}</p>
              </div>
            )}
            <p className="text-sm font-medium text-slate-600 leading-relaxed uppercase">
              {message}
            </p>
          </div>

          <div className="flex gap-4 pt-4">
            <Button 
              variant="ghost" 
              disabled={isLoading}
              className="flex-1 h-12 rounded-none font-black uppercase text-[10px] text-slate-400" 
              onClick={() => onOpenChange(false)}
            >
              Abort Protocol
            </Button>
            <Button 
              disabled={isLoading}
              className="flex-1 bg-[#E10600] hover:bg-red-700 text-white rounded-none h-12 font-black uppercase text-[10px] shadow-xl shadow-red-600/20 flex gap-2"
              onClick={onConfirm}
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              Confirm Destruction
            </Button>
          </div>
        </div>

        <footer className="p-4 bg-slate-50 text-center border-t border-slate-100">
           <p className="text-[8px] font-bold text-slate-300 uppercase tracking-[0.4em]">Proprietary Deletion Matrix v2.4</p>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

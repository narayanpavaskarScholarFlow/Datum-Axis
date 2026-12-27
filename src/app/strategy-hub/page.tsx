
"use client";

import { useState, useEffect, useMemo } from 'react';
import { LoanProjectHub } from '@/components/loan-project-hub';
import { FirebaseClientProvider, useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { ShieldAlert, RefreshCw } from 'lucide-react';
import { collection } from 'firebase/firestore';
import { SystemUser } from '@/lib/types';
import placeholderImages from '@/app/lib/placeholder-images.json';
import { useToast } from '@/hooks/use-toast';

function StrategyHubInternal() {
  const { user, isUserLoading } = useUser();
  const db = useFirestore();
  const { toast } = useToast();
  
  const [localUserToken, setLocalUserToken] = useState<string | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem('jayasimha_user');
    if (stored) setLocalUserToken(stored);
  }, []);

  const usersQuery = useMemoFirebase(() => collection(db, 'users'), [db]);
  const { data: usersData, isLoading: isUsersLoading } = useCollection<SystemUser>(usersQuery);

  const currentUserData = useMemo(() => {
    if (user?.uid && usersData) {
      const match = usersData.find(u => u.id === user.uid);
      if (match) return match;
    }
    
    if (localUserToken && usersData) {
      const match = usersData.find(u => u.id === localUserToken || u.username === localUserToken || u.email === localUserToken);
      if (match) return match;
      if (localUserToken === 'admin-master-node') {
        return usersData.find(u => u.role === 'Master Admin') || null;
      }
    }
    return null;
  }, [user, usersData, localUserToken]);

  // Global Inactivity Protocol: 3-Minute Auto-Logout Watchdog
  useEffect(() => {
    if (!currentUserData) return;

    let timeoutId: NodeJS.Timeout;
    const INACTIVITY_LIMIT = 180000; // 3 minutes

    const handleInactivityLogout = () => {
      localStorage.removeItem('jayasimha_user');
      setLocalUserToken(null);
      toast({
        title: "Session Expired",
        description: "Session expired due to 3 minutes of inactivity. Please sign in again.",
        variant: "destructive"
      });
      window.location.href = '/';
    };

    const resetInactivityTimer = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(handleInactivityLogout, INACTIVITY_LIMIT);
    };

    const interactionEvents = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    interactionEvents.forEach(event => window.addEventListener(event, resetInactivityTimer));
    resetInactivityTimer();

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      interactionEvents.forEach(event => window.removeEventListener(event, resetInactivityTimer));
    };
  }, [currentUserData, toast]);

  const masterAdmin = useMemo(() => {
    return usersData?.find(u => u.role === 'Master Admin' || u.name?.toLowerCase() === 'master admin');
  }, [usersData]);

  const brandLogo = useMemo(() => {
    return masterAdmin?.uiSettings?.brandLogo || placeholderImages.placeholderImages.find(i => i.id === 'brand-logo')?.imageUrl || '';
  }, [masterAdmin]);

  // AUTH GATEKEEPER: Neutral Initialization State
  if (isUserLoading || (user && isUsersLoading)) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-50">
        <RefreshCw className="h-8 w-8 text-primary animate-spin mb-4" />
        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Synchronizing Identity Matrix...</p>
      </div>
    );
  }

  // AUTH GATEKEEPER: Identity Authentication Required
  if (!currentUserData) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-[#001F3D] text-white">
        <ShieldAlert className="h-16 w-16 text-primary mb-6" />
        <h1 className="text-2xl font-display font-bold uppercase tracking-tight">Identity Authentication Required</h1>
        <p className="text-xs text-white/40 mt-2 uppercase tracking-widest">Access Strategy Hub at the primary command gateway.</p>
        <a href="/" className="mt-10 px-8 py-3 bg-white text-[#001F3D] rounded-xl font-bold uppercase text-[10px] tracking-widest shadow-xl">Return to Gateway</a>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        <LoanProjectHub brandLogo={brandLogo} />
      </div>
    </div>
  );
}

export default function StrategyHub() {
  return (
    <FirebaseClientProvider>
      <StrategyHubInternal />
    </FirebaseClientProvider>
  );
}

'use client';
// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
// the original creator and sole owner of this design and system.
//
// All patent rights associated with this work belong exclusively to Timothy Angelo
// O'Neil, independent of any corporate entity affiliation.
//
// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

import { fetchClient, offlineStorage, type QueuedFetchRequest } from '@repo/utils/client';
import { useCallback, useEffect, useState } from 'react';

export function useFetchOfflineQueue() {
  const [pendingQueue, setPendingQueue] = useState<QueuedFetchRequest[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);

  const refreshQueue = useCallback(async () => {
    try {
      const pending = await offlineStorage.getPending();
      setPendingQueue(pending);
    } catch {
      setPendingQueue([]);
    }
  }, []);

  const flushQueue = useCallback(async () => {
    setIsSyncing(true);
    try {
      const res = await fetchClient.flushOfflineQueue();
      await refreshQueue();
      return res;
    } finally {
      setIsSyncing(false);
    }
  }, [refreshQueue]);

  useEffect(() => {
    refreshQueue();

    const handleOnline = () => {
      setIsOnline(true);
      flushQueue();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
    };
  }, [refreshQueue, flushQueue]);

  return {
    pendingQueue,
    pendingCount: pendingQueue.length,
    isOnline,
    isSyncing,
    flushQueue,
    refreshQueue,
  };
}

'use client';
import { useEffect } from 'react';
import { resumeImages } from '@/lib/capture';
import { startSync, useSyncStatus } from '@/lib/sync';

// Starts background sync once, on whichever screen the app opens, and finishes
// copying any pictures left over from last time.
export default function SyncBoot() {
  const { email } = useSyncStatus();
  useEffect(() => {
    startSync();
  }, []);
  useEffect(() => {
    if (email) void resumeImages();
  }, [email]);
  return null;
}

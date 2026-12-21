import { useEffect, useState } from 'react';
import { useDeviceState, type DataSaverMode } from './deviceStore';

interface NetworkInformationLike extends EventTarget {
  saveData?: boolean;
  effectiveType?: string;
  type?: string;
  downlink?: number;
}

function getConnection(): NetworkInformationLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

export interface NetworkSnapshot {
  online: boolean;
  /** Phone's own "Data saver"/"Lite mode" is on. */
  saveData: boolean;
  /** 'slow-2g' | '2g' | '3g' | '4g' or '' when the browser does not say. */
  effectiveType: string;
  /** 'wifi' | 'cellular' | ... or '' when unknown. */
  type: string;
}

export function readNetwork(): NetworkSnapshot {
  const c = getConnection();
  return {
    online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
    saveData: Boolean(c?.saveData),
    effectiveType: c?.effectiveType || '',
    type: c?.type || '',
  };
}

/** True when the connection looks slow or metered (the "auto" data-saver trigger). */
export function isConstrainedNetwork(n: NetworkSnapshot): boolean {
  if (n.saveData) return true;
  if (n.effectiveType === 'slow-2g' || n.effectiveType === '2g' || n.effectiveType === '3g') {
    return true;
  }
  if (n.type === 'cellular') return true;
  return false;
}

export function useNetwork(): NetworkSnapshot {
  const [snap, setSnap] = useState<NetworkSnapshot>(() => readNetwork());
  useEffect(() => {
    const update = () => setSnap(readNetwork());
    const c = getConnection();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    c?.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      c?.removeEventListener?.('change', update);
    };
  }, []);
  return snap;
}

export function resolveDataSaver(mode: DataSaverMode, n: NetworkSnapshot): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return isConstrainedNetwork(n);
}

/** Whether data saver is in effect right now, given the user's mode and the network. */
export function useDataSaver(): { active: boolean; mode: DataSaverMode; network: NetworkSnapshot } {
  const { dataSaverMode } = useDeviceState();
  const network = useNetwork();
  return { active: resolveDataSaver(dataSaverMode, network), mode: dataSaverMode, network };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { AdminConsole } from './components/AdminConsole';
import { AuthScreen } from './components/AuthScreen';
import { GvcnWorkspace } from './components/GvcnWorkspace';
import { apiFetch, getAuthToken, setAuthToken } from './lib/api';
import type { UserProfile } from './types';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [syncTick, setSyncTick] = useState(0);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  const loadMe = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setCheckingAuth(false);
      return;
    }
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      setUser(res.user);
    } catch {
      setAuthToken(null);
      setUser(null);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  // Browser online/offline status listener
  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      setSyncTick((t) => t + 1);
    };
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Multi-device SSE real-time sync stream
  useEffect(() => {
    const token = getAuthToken();
    if (!user || !token) return;

    const es = new EventSource(`/api/sync/stream?token=${encodeURIComponent(token)}`);
    es.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'sync') {
          setSyncTick((t) => t + 1);
          if (msg.scope === 'user' || msg.scope === 'admin') {
            loadMe();
          }
        }
      } catch {
        // Ignore ping parse
      }
    };
    es.onopen = () => setIsOffline(false);
    es.onerror = () => {
      // Browser EventSource auto-reconnects; flag offline if navigator offline
      if (!navigator.onLine) setIsOffline(true);
    };

    return () => es.close();
  }, [user?.user_id, loadMe]);

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
  }

  async function handleLogoutAll() {
    try {
      await apiFetch('/api/auth/logout-all', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-500">Đang khởi tạo FPT Vinh Scoreboard...</div>
      </div>
    );
  }

  if (!user || user.account_status !== 'active' || (user.role === 'gvcn' && !user.assigned_class_id)) {
    return (
      <AuthScreen
        currentUser={user}
        onAuthenticated={(u) => {
          setUser(u);
          setSyncTick((t) => t + 1);
        }}
        onLogout={handleLogout}
      />
    );
  }

  if (user.role === 'admin') {
    return (
      <AdminConsole
        currentUser={user}
        syncTick={syncTick}
        isOffline={isOffline}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <GvcnWorkspace
      currentUser={user}
      syncTick={syncTick}
      isOffline={isOffline}
      onLogout={handleLogout}
      onLogoutAll={handleLogoutAll}
    />
  );
}

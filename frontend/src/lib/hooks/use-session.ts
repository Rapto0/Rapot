'use client';

import { useSyncExternalStore } from 'react';
import { getSession, getSessionChecked, getSessionGeneration, subscribeSession } from '../auth/session';

export function useSession() {
    return useSyncExternalStore(subscribeSession, getSession, () => null);
}

export function useSessionChecked() {
    return useSyncExternalStore(subscribeSession, getSessionChecked, () => false);
}

export function useSessionGeneration() {
    return useSyncExternalStore(subscribeSession, getSessionGeneration, () => 0);
}

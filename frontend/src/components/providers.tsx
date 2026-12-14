'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { subscribeSessionChange } from '@/lib/auth/session';
import { ApiError } from '@/lib/api/core';
import { fetchWsTicket, hydrateSession } from '@/lib/api/auth-api';
import { resolveRealtimeWsBaseUrl } from '@/lib/realtime/url';
import { cleanupLegacyBrowserSettings } from '@/lib/browser-preferences';
import { BinanceTickerFeed } from '@/lib/binance-ticker-feed';
import { BinanceTickerContext } from '@/lib/hooks/use-binance-ticker';
import { useRealtimeStore } from '@/lib/realtime/store';

export function Providers({ children }: { children: React.ReactNode }) {
    const [ticker] = useState(() => new BinanceTickerFeed(
        () => resolveRealtimeWsBaseUrl(window.location.origin, process.env.NEXT_PUBLIC_API_URL, process.env.NEXT_PUBLIC_WS_URL) + "/ticker",
        fetchWsTicket,
    ));
    const [queryClient] = useState(
        () =>
            new QueryClient({
                defaultOptions: {
                    queries: {
                        staleTime: 30 * 1000, // 30 seconds
                        refetchInterval: false, // Disable global auto-refetch; each query sets its own
                        refetchOnWindowFocus: false,
                        retry: (count, error) => !(error instanceof ApiError &&
                            [401, 403, 429].includes(error.status)) && count < 2,
                    },
                },
            })
    );

    useEffect(() => {
        const reset = () => {
            ticker.reset();
            useRealtimeStore.getState().resetPrivateData();
            queryClient.clear();
        };
        const unsubscribe = subscribeSessionChange(reset);
        cleanupLegacyBrowserSettings();
        void hydrateSession();
        return () => {
            unsubscribe();
            reset();
        };
    }, [queryClient, ticker]);

    return (
        <QueryClientProvider client={queryClient}>
            <BinanceTickerContext.Provider value={ticker}>
                {children}
            </BinanceTickerContext.Provider>
        </QueryClientProvider>
    );
}

import { API_BASE_URL, ApiError, fetchApi } from './core';
import { isDegradedApiHealth } from '../health-status';
import type { RsiSnapshot, RsiTimeframe, TrackerMarket, TrackerSelection } from '../rsi-tracker';
import type { ScreenerRequest, ScreenerResult } from '../market-screener';
import type {
    ApiHealth,
    ApiStrategyInspector,
    LogEntry,
    StrategyInspectorParams,
    SymbolsResponse,
} from './types';

export interface Telemetry {
    providers: Array<{ name: string; status: string; latency_ms?: number | null; quota?: string | null; circuit?: string | null }>;
    cpu_percent?: number;
    ram_available_mb?: number;
    disk_free_mb?: number;
    cache_entries?: number;
    swap_used_mb?: number;
    load_1m?: number;
}

export function fetchTelemetry(signal?: AbortSignal): Promise<Telemetry> {
    return fetchApi<Telemetry>(`${API_BASE_URL}/ops/telemetry`, { signal });
}

export async function fetchHealth(signal?: AbortSignal): Promise<ApiHealth> {
    return fetchApi<ApiHealth>(`${API_BASE_URL}/health`, {
        signal,
        acceptErrorResponse: (status, payload) => status === 503 && isDegradedApiHealth(payload),
    });
}

export async function fetchBistSymbols(signal?: AbortSignal): Promise<SymbolsResponse> {
    return fetchApi<SymbolsResponse>(`${API_BASE_URL}/symbols/bist`, { signal });
}

export async function fetchCryptoSymbols(signal?: AbortSignal): Promise<SymbolsResponse> {
    return fetchApi<SymbolsResponse>(`${API_BASE_URL}/symbols/crypto`, { signal });
}

export function fetchMarketScreener(payload: ScreenerRequest, signal?: AbortSignal): Promise<ScreenerResult> {
    return fetchApi(`${API_BASE_URL}/market/screener`, { method: 'POST', body: JSON.stringify(payload), signal });
}

export async function fetchRsiSnapshot(
    view: string, market: TrackerMarket, symbols: string[], periods: RsiTimeframe[], signal?: AbortSignal,
    selection?: TrackerSelection, mode?: "closed" | "developing",
    snapshotId?: string,
): Promise<RsiSnapshot> {
    const timeout = AbortSignal.timeout(8_000);
    try {
        return await fetchApi(`${API_BASE_URL}/market/rsi-tracker`, {
            method: 'POST', body: JSON.stringify({ view, market, symbols, periods, selection, mode, snapshot_id: snapshotId }),
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
    } catch (error) {
        if (timeout.aborted && !signal?.aborted) {
            throw new ApiError('RSI isteği zaman aşımına uğradı.', 408);
        }
        throw error;
    }
}

export type LogLevel = 'DEBUG' | 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';

export async function fetchLogPage({ limit = 50, level, before, signal }: {
    limit?: number;
    level?: LogLevel;
    before?: string;
    signal?: AbortSignal;
}) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (level) params.set('level', level);
    if (before) params.set('before', before);
    let nextCursor: string | null = null;
    const entries = await fetchApi<LogEntry[]>(`${API_BASE_URL}/logs?${params}`, {
        signal,
        onResponseHeaders: headers => { nextCursor = headers.get('X-Next-Log-Cursor'); },
    });
    return { entries, nextCursor };
}

export async function fetchStrategyInspector(
    params: StrategyInspectorParams, signal?: AbortSignal,
): Promise<ApiStrategyInspector> {
    const searchParams = new URLSearchParams();
    searchParams.set('symbol', params.symbol);
    searchParams.set('strategy', params.strategy);
    if (params.market_type && params.market_type !== 'AUTO') {
        searchParams.set('market_type', params.market_type);
    }

    return fetchApi<ApiStrategyInspector>(
        `${API_BASE_URL}/ops/strategy-inspector?${searchParams.toString()}`, { signal }
    );
}

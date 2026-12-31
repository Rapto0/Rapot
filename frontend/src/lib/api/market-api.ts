import { API_BASE_URL, fetchApi } from './core';
import type {
    CandlesResponse,
    GlobalIndexData,
    MarketMetricsItem,
    MarketOverviewResponse,
    TickerData,
} from './types';

export type MarketDataSourceMode = 'default' | 'legacy';

export async function fetchCandles(
    symbol: string,
    marketType: string = 'BIST',
    timeframe: string = '1d',
    limit: number = 500,
    options: { signal?: AbortSignal; source?: MarketDataSourceMode; before?: number; dataVersion?: string } = {}
): Promise<CandlesResponse> {
    const { source, before, dataVersion, ...requestOptions } = options;
    const params = new URLSearchParams({ market_type: marketType, timeframe, limit: String(limit) });
    if (source === 'legacy') params.set('source', 'legacy');
    if (before !== undefined) params.set('before', String(before));
    if (dataVersion) params.set('data_version', dataVersion);
    return fetchApi<CandlesResponse>(
        `${API_BASE_URL}/candles/${encodeURIComponent(symbol)}?${params}`,
        requestOptions
    );
}

export async function fetchTicker(): Promise<TickerData[]> {
    return fetchApi<TickerData[]>(`${API_BASE_URL}/market/ticker`);
}

export async function fetchMarketOverview(): Promise<MarketOverviewResponse> {
    return fetchApi<MarketOverviewResponse>(`${API_BASE_URL}/market/overview`);
}

export async function fetchGlobalIndices(
    symbols: string[],
    options: { signal?: AbortSignal; source?: MarketDataSourceMode } = {}
): Promise<GlobalIndexData[]> {
    if (symbols.length > 50) throw new Error('Bir sorguda en fazla 50 sembol kullanılabilir.');
    const { source, ...requestOptions } = options;
    const params = new URLSearchParams();
    symbols.forEach((value) => params.append('symbol', value));
    if (source === 'legacy') params.set('source', 'legacy');
    const query = params.toString();
    return fetchApi<GlobalIndexData[]>(
        `${API_BASE_URL}/market/indices${query ? `?${query}` : ''}`,
        requestOptions
    );
}

export async function fetchMarketMetrics(keys: string[], options: { signal?: AbortSignal } = {}): Promise<Record<string, MarketMetricsItem>> {
    if (keys.length > 50) throw new Error('Bir sorguda en fazla 50 sembol kullanılabilir.');
    if (keys.some((key) => !key.startsWith('BIST:') && !key.startsWith('Kripto:'))) {
        throw new Error('Desteklenmeyen piyasa.');
    }
    const cryptoKeys = keys.filter((key) => key.startsWith('Kripto:'));
    if (!cryptoKeys.length) return {};
    const searchParams = new URLSearchParams();
    cryptoKeys.forEach((value) => searchParams.append('key', value));
    return fetchApi(API_BASE_URL + '/market/metrics?' + searchParams, options);
}

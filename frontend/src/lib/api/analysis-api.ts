import { API_BASE_URL, fetchApi } from './core';
import type {
    AIAnalysisParams,
    AnalysesParams,
    ApiAIAnalysis,
    ApiAIAnalysisDetail,
    StructuredAIAnalysisResponse,
} from './types';

export async function fetchAnalyses(params: AnalysesParams = {}, signal?: AbortSignal): Promise<ApiAIAnalysis[]> {
    const searchParams = new URLSearchParams();
    if (params.symbol) searchParams.set('symbol', params.symbol);
    if (params.market_type) searchParams.set('market_type', params.market_type);
    if (params.limit) searchParams.set('limit', params.limit.toString());
    if (params.manual_only) searchParams.set('manual_only', 'true');

    const query = searchParams.toString();
    const url = `${API_BASE_URL}/analyses${query ? `?${query}` : ''}`;

    return fetchApi<ApiAIAnalysis[]>(url, { signal });
}

export async function fetchAnalysis(id: number, signal?: AbortSignal): Promise<ApiAIAnalysisDetail> {
    return fetchApi<ApiAIAnalysisDetail>(`${API_BASE_URL}/analyses/${id}`, { signal });
}

export async function fetchAIAnalysis(params: AIAnalysisParams, signal?: AbortSignal): Promise<StructuredAIAnalysisResponse> {
    const searchParams = new URLSearchParams();
    searchParams.set('symbol', params.symbol);
    if (params.market_type && params.market_type !== 'AUTO') {
        searchParams.set('market_type', params.market_type);
    }
    if (params.strategy) {
        searchParams.set('strategy', params.strategy);
    }
    if (params.timeframe && params.timeframe !== 'ALL') {
        searchParams.set('timeframe', params.timeframe);
    }

    return fetchApi<StructuredAIAnalysisResponse>(
        `${API_BASE_URL}/market/analysis?${searchParams.toString()}`, { signal }
    );
}

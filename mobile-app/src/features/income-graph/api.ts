import { apiRequest } from "@/lib/api";
import type {
  CorrectionPayload,
  IncomeGraphResponse,
  IncomeImportResult,
  IncomeSummary,
  IncomeTransactionDetail,
  ObservationInput,
} from "./types";

export async function importIncomeObservations(params: {
  observations: ObservationInput[];
  clientBatchId?: string;
  includeSimulator?: boolean;
  signal?: AbortSignal;
}): Promise<IncomeImportResult> {
  return apiRequest<IncomeImportResult>("/income/import", {
    method: "POST",
    signal: params.signal,
    body: {
      client_batch_id: params.clientBatchId ?? null,
      observations: params.observations,
      include_simulator: params.includeSimulator ?? true,
    },
  });
}

export async function syncSimulatorIncome(signal?: AbortSignal): Promise<IncomeImportResult> {
  return apiRequest<IncomeImportResult>("/income/simulator/sync", {
    method: "POST",
    signal,
  });
}

export async function fetchIncomeSummary(month?: string): Promise<IncomeSummary> {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return apiRequest<IncomeSummary>(`/income/summary${query}`);
}

export async function fetchIncomeGraph(
  month?: string
): Promise<IncomeGraphResponse> {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return apiRequest<IncomeGraphResponse>(`/income/graph${query}`);
}

export async function fetchIncomeTransactionDetail(
  transactionId: number
): Promise<IncomeTransactionDetail> {
  return apiRequest<IncomeTransactionDetail>(
    `/income/transactions/${transactionId}`
  );
}

export async function correctIncomeTransaction(
  transactionId: number,
  payload: CorrectionPayload
): Promise<IncomeTransactionDetail> {
  return apiRequest<IncomeTransactionDetail>(
    `/income/transactions/${transactionId}/correction`,
    {
      method: "PATCH",
      body: payload,
    }
  );
}

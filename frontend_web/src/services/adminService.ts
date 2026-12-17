import { appConfig } from "../config/env";
import { authService } from "./authService";

export interface CustomerSummaryItem {
  person_id: string;
  username: string | null;
  full_name: string;
  occupation_tag: string | null;
  income_pattern: string;
  kyc_level: string;
  state: string | null;
  district: string | null;
  account_count: number;
  total_liquid_paise: number;
  active_loan_count: number;
  max_dpd: number;
  open_conflict_count: number;
  business_names: string[];
  tx_count: number;
  quick_risk_tier: "PRIME" | "MEDIUM" | "HIGH_RISK" | "REVIEW" | string;
}

export interface LoanDecisionPayload {
  decision: "APPROVE" | "HOLD" | "REJECT";
  loan_type: string;
  principal_paise: number;
  tenure_months: number;
  rate_bps: number;
  notes: string;
  application_id?: string;
}

export interface LoanRequestNotificationItem {
  id: string;
  person_id: string;
  username: string;
  full_name: string;
  kyc_level: string;
  disbursal_account_id: number;
  loan_type: string;
  requested_amount_paise: number;
  sanctioned_amount_paise: number | null;
  tenure_months: number;
  purpose: string | null;
  status: string;
  manager_notes: string | null;
  created_at: string;
}

export interface LoanDecisionResponse {
  person_id: string;
  decision: string;
  loan_id: string | null;
  loan_account_id: number | null;
  emi_paise: number | null;
  disbursed_to_account_id: number | null;
  message: string;
}

export interface AssessmentResponse {
  person: {
    id: string;
    user_id: string | null;
    full_name: string;
    dob: string | null;
    state: string | null;
    district: string | null;
    occupation_tag: string | null;
    income_pattern: string;
    kyc_level: string;
  };
  accounts: {
    id: number;
    account_code: string;
    product_type: string;
    nickname: string;
    balance: number;
    status: string;
  }[];
  businesses: {
    id: string;
    legal_name: string;
    trade_name: string | null;
    constitution: string;
    gstin: string | null;
    gst_status: string | null;
    cin: string | null;
    udyam_number: string | null;
    verification_status: string;
    declared_monthly_sales_paise: number | null;
  }[];
  identity_conflicts: {
    id: string;
    conflict_type: string;
    status: string;
    details: Record<string, unknown> | null;
  }[];
  loans: {
    id: string;
    loan_type: string;
    principal_paise: number;
    emi_paise: number;
    outstanding_paise: number;
    dpd: number;
    status: string;
  }[];
  transaction_count: number;
  graph_data: {
    nodes: {
      id: string;
      label: string;
      type: "person" | "account" | "business" | "device" | "counterparty" | "loan" | "shg" | string;
      meta: string;
      risk: "normal" | "prime" | "medium" | "high" | string;
    }[];
    edges: {
      id: string;
      source: string;
      target: string;
      label: string;
      amount_paise: number;
      kind: string;
      is_fraud: boolean;
    }[];
  };
  layer1_fraud: {
    composite_fraud_risk: number;
    fraud_verdict: string;
    algo_1_flowscope: {
      name: string;
      score: number;
      pass_through_count: number;
      overall_outflow_inflow_ratio: number;
      inflow_counterparties: number;
      outflow_counterparties: number;
      samples: {
        txn_id: number;
        inflow_paise: number;
        outflow_24h_paise: number;
        ratio: number;
        channel: string;
        at: string;
      }[];
    };
    algo_2_temporal_cycles: {
      name: string;
      score: number;
      cycle_count: number;
      samples: {
        path: string[];
        amount_paise: number;
        delta_hours: number;
        started_at: string;
      }[];
    };
    algo_3_neighborhood_gcn: {
      name: string;
      score: number;
      suspect_neighbor_vpas: string[];
      neighbor_risk_ratio: number;
      hop1_internal_vpas?: number;
      hop2_txn_count?: number;
      hop2_unique_targets?: number;
      hop2_passthrough_count?: number;
      shared_external_sinks?: string[];
      ppr_risk?: number;
      hop2_paths_sample?: {
        hop1_vpa: string;
        hop2_target: string;
        hop1_amount_paise: number;
        hop2_amount_paise: number;
        retention_ratio: number;
        delta_hours: number;
      }[];
    };
    algo_4_mad_cash_stuffing: {
      name: string;
      score: number;
      cdm_spike_count: number;
      round_cash_count: number;
      mad_z_score: number;
    };
    algo_5_berg_digital_footprint: {
      name: string;
      score: number;
      shared_device_persons: number;
      untrusted_devices: number;
      geo_jump_count: number;
      late_night_ratio: number;
    };
  };
  layer2_income: {
    lean_month_floor_paise: number;
    median_monthly_income_paise: number;
    adaptive_recent_median_paise: number;
    cqr_interval_paise: [number, number];
    isi: number;
    hhi: number;
    months_observed: number;
    monthly_series: { month: string; purified_paise: number }[];
    algo_6_verifiability_tiers: {
      name: string;
      tier1_verified_paise: number;
      tier2_corroborated_paise: number;
      tier3_self_declared_raw_paise: number;
      tier3_capped_paise: number;
      platform_earnings_rows: number;
      merchant_settlement_rows: number;
      hhi: number;
    };
    algo_7_empirical_bayes: {
      name: string;
      cohort: string;
      cohort_prior_paise: number;
      raw_mean_paise: number;
      eb_weight: number;
      posterior_mean_paise: number;
    };
    algo_8_cqr: {
      name: string;
      q20_paise: number;
      q50_paise: number;
      q80_paise: number;
      conformal_band_paise: [number, number];
      isi: number;
    };
    algo_9_non_exchangeable_conformal: {
      name: string;
      decay_lambda: number;
      adaptive_q20_paise: number;
      adaptive_q50_paise: number;
      lean_month_floor_paise: number;
    };
    algo_10_consumption_regularity: {
      name: string;
      essential_spend_paise: number;
      essential_ratio: number;
      regularity_score: number;
    };
  };
  layer3_underwriting: {
    decision: string;
    risk_grade: string;
    scorecard_points: number;
    calibrated_pd: number;
    max_safe_emi_paise: number;
    requested_evaluation: {
      requested_amount_paise: number;
      tenure_months: number;
      rate_bps: number;
      estimated_emi_paise: number;
      post_loan_foir_lean: number;
      max_eligible_principal_paise: number;
      verdict: string;
    };
    recommended_loans: {
      loan_type: string;
      title: string;
      recommended_principal_paise: number;
      tenure_months: number;
      rate_bps: number;
      estimated_emi_paise: number;
      rationale: string;
    }[];
    reason_codes: { code: string; severity: string; detail: string }[];
    matched_schemes: {
      scheme_id: string;
      name: string;
      benefit_paise: number;
      schedule: string;
    }[];
    algo_11_social_network: {
      name: string;
      network_score: number;
      active_shg_memberships: number;
      accepted_person_links: number;
      active_circle_delegations: number;
      unique_counterparties: number;
    };
    algo_12_finreglab_scorecard: {
      name: string;
      scorecard_points: number;
      calibrated_pd: number;
      foir_lean: number;
      adb_cushion_ratio: number;
      liquid_balance_paise: number;
      existing_obligations_paise: number;
      failed_nach_count: number;
      max_dpd: number;
      open_identity_conflicts: number;
      recent_bureau_enquiries: number;
    };
  };
}

async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const session = authService.getSession();
  if (!session?.accessToken) {
    throw new Error("Admin session missing. Please sign in again.");
  }
  const res = await fetch(`${appConfig.apiBaseUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.accessToken}`,
      "ngrok-skip-browser-warning": "true",
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    authService.logout();
    window.location.href = "/login";
    throw new Error("Session expired.");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      typeof err.detail === "string" ? err.detail : `Request failed (${res.status})`,
    );
  }
  return res.json() as Promise<T>;
}

export const adminService = {
  listCustomers(): Promise<CustomerSummaryItem[]> {
    return adminFetch<CustomerSummaryItem[]>("/admin/customers");
  },
  listLoanRequests(status?: string): Promise<LoanRequestNotificationItem[]> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : "";
    return adminFetch<LoanRequestNotificationItem[]>(`/admin/loan-requests${qs}`);
  },
  getAssessment(
    personId: string,
    opts?: { requested_amount_paise?: number; tenure_months?: number; rate_bps?: number },
  ): Promise<AssessmentResponse> {
    const params = new URLSearchParams();
    if (opts?.requested_amount_paise && opts.requested_amount_paise > 0) {
      params.set("requested_amount_paise", String(opts.requested_amount_paise));
    }
    if (opts?.tenure_months) params.set("tenure_months", String(opts.tenure_months));
    if (opts?.rate_bps) params.set("rate_bps", String(opts.rate_bps));
    const qs = params.toString() ? `?${params.toString()}` : "";
    return adminFetch<AssessmentResponse>(`/admin/customers/${personId}/assessment${qs}`);
  },
  submitLoanDecision(
    personId: string,
    payload: LoanDecisionPayload,
  ): Promise<LoanDecisionResponse> {
    return adminFetch<LoanDecisionResponse>(
      `/admin/customers/${personId}/loan-decision`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  },
};

export function formatInr(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format((paise || 0) / 100);
}

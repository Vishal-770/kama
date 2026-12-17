import type { AssessmentResponse } from "../../services/adminService";
import { formatInr } from "../../services/adminService";

export const fraudWeights = { 1: 22, 2: 26, 3: 22, 4: 17, 5: 13 } as const;
export const fraudPenaltyCap = 45;
export const scorecardBase = 52;
export const scorecardCaps = { stability: 18, liquidity: 12, consumption: 10, network: 8 } as const;

const pointPrecision = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export type AlgorithmId = keyof typeof fraudWeights | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export function algorithmImpact(id: AlgorithmId, data: AssessmentResponse) {
  const { layer1_fraud: fraud, layer2_income: income, layer3_underwriting: underwriting } = data;
  const scores = {
    1: fraud.algo_1_flowscope.score,
    2: fraud.algo_2_temporal_cycles.score,
    3: fraud.algo_3_neighborhood_gcn.score,
    4: fraud.algo_4_mad_cash_stuffing.score,
    5: fraud.algo_5_berg_digital_footprint.score,
  };

  if (id <= 5) {
    const fraudId = id as keyof typeof fraudWeights;
    const weight = fraudWeights[fraudId] / 100;
    const contribution = scores[fraudId] * weight;
    const deduction = contribution * fraudPenaltyCap;
    return {
      rule: `${fraudWeights[fraudId]}% of composite fraud risk`,
      result: deduction ? `−${pointPrecision.format(deduction)} points` : "0.00 points",
      detail: `Score ${scores[fraudId]} × ${weight.toFixed(2)} adds ${contribution.toFixed(3)} to composite fraud risk. Every 1.0 of composite risk deducts ${fraudPenaltyCap} scorecard points. This factor can deduct up to ${(weight * fraudPenaltyCap).toFixed(2)} points. The applicant deduction is approximate because the engine rounds the composite.`,
    };
  }

  switch (id) {
    case 6:
      return {
        rule: "Income verification",
        result: "Feeds Algorithms 7–9",
        detail:
          "Verified inflows count in full, customer confirmations count at 65% or 100%, and declared cash is capped at 35% of verified inflows. The resulting monthly series feeds the income calculations.",
      };
    case 7:
      return {
        rule: "Applicant data / cohort prior",
        result: `${(income.algo_7_empirical_bayes.eb_weight * 100).toFixed(1)}% / ${((1 - income.algo_7_empirical_bayes.eb_weight) * 100).toFixed(1)}%`,
        detail:
          "The posterior supplies the quantile estimate when there are fewer than three months and the lean-month floor when there are fewer than four months.",
      };
    case 8:
    case 10:
    case 11: {
      const factor =
        id === 8
          ? { name: "Income Stability Index", score: income.isi, cap: scorecardCaps.stability }
          : id === 10
            ? {
                name: "Consumption regularity",
                score: income.algo_10_consumption_regularity.regularity_score,
                cap: scorecardCaps.consumption,
              }
            : {
                name: "Network score",
                score: underwriting.algo_11_social_network.network_score,
                cap: scorecardCaps.network,
              };
      return {
        rule: `Up to +${factor.cap} scorecard points`,
        result: `+${pointPrecision.format(Math.min(factor.cap, factor.score * factor.cap))} points`,
        detail: `${factor.name} ${factor.score} × ${factor.cap}. The engine applies this contribution before rounding the final score.`,
      };
    }
    case 9:
      return {
        rule: "Repayment capacity",
        result: `${formatInr(income.lean_month_floor_paise)} / month`,
        detail:
          "The income floor sets the denominator for the obligation ratio and the 45% ceiling used to size a safe monthly instalment.",
      };
    case 12:
      return {
        rule: `${scorecardBase}-point starting score`,
        result: `${underwriting.scorecard_points} / 100`,
        detail:
          "The engine adds and subtracts the factor contributions, clamps the score to 0–100, and maps it to a probability of default. Hard rejection rules take precedence over the score grade.",
      };
    default:
      throw new Error(`Unknown algorithm: ${id}`);
  }
}

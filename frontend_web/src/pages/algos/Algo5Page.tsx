import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { adminService, type AssessmentResponse } from "../../services/adminService";
import { DonutChart, HorizontalBarChart, MetricTile, StepMathCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo5Page() {
  const { personId } = useParams<{ personId: string }>();
  const [snap, setSnap] = useState<AssessmentResponse | null>(null);
  useEffect(() => {
    if (personId) adminService.getAssessment(personId).then(setSnap);
  }, [personId]);

  const score = snap?.layer1_fraud.algo_5_berg_digital_footprint.score ?? 0;

  return (
    <AlgoPageShell
      algoId={5}
      layerLabel="Layer 1 · Graph Fraud"
      paper="Berg, Burg, Gombovic & Puri, RFS 2020"
      title="Digital Footprint & Telemetry Anomaly"
      scoreLabel={`Risk ${score}`}
      scoreTone={score >= 0.4 ? "bad" : score >= 0.2 ? "warn" : "good"}
      why="Captures behavioral risk from shared devices, untrusted emulators, impossible geo-jumps, and late-night (00:00–05:00) transaction bursts."
      realLifeDanger="One fraud ring operator controlling multiple KYC identities from the same phone/emulator across Mumbai & Delhi."
    >
      {(data) => {
        const algo = data.layer1_fraud.algo_5_berg_digital_footprint;
        const nightPct = Number((algo.late_night_ratio * 100).toFixed(1));
        const dayPct = Number((100 - nightPct).toFixed(1));
        return (
          <>
            <StepMathCard
              generalFormula="Score_DF = min(1, 0.35*I(shared_dev>1) + 0.25*untrusted + min(0.30, 0.08*geo_jumps) + 0.20*I(night>15%))"
              substitutedFormula={`Score_DF = min(1.0, ${algo.shared_device_persons > 1 ? "0.35" : "0.00"} + 0.25*${algo.untrusted_devices} + ${Math.min(0.3, algo.geo_jump_count * 0.08).toFixed(2)} + ${algo.late_night_ratio > 0.15 ? "0.20" : "0.00"}) = ${algo.score}`}
              steps={[
                { label: "Shared Device Persons", value: String(algo.shared_device_persons) },
                { label: "Untrusted Devices", value: String(algo.untrusted_devices) },
                { label: "Geo-Jumps (<24h)", value: String(algo.geo_jump_count) },
                { label: "Late-Night Share", value: `${nightPct}%` },
              ]}
            />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricTile label="Footprint Risk" value={String(algo.score)} tone={algo.score >= 0.4 ? "bad" : "good"} />
              <MetricTile label="Shared Device Users" value={String(algo.shared_device_persons)} tone={algo.shared_device_persons > 1 ? "bad" : "good"} />
              <MetricTile label="Geo-Jumps" value={String(algo.geo_jump_count)} tone={algo.geo_jump_count > 2 ? "warn" : "good"} />
              <MetricTile label="Late-Night Txns" value={`${nightPct}%`} tone={nightPct > 15 ? "warn" : "good"} />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <DonutChart
                title="Daytime vs Late-Night (00:00–05:00) Activity"
                centerValue={`${nightPct}%`}
                centerLabel="Late Night"
                slices={[
                  { label: "Daytime / Business Hours", value: dayPct, color: "#0f2942" },
                  { label: "Late Night (00:00–05:00)", value: nightPct, color: "#f43f5e" },
                ]}
              />

              <HorizontalBarChart
                title="Digital Footprint Risk Components"
                maxOverride={0.4}
                items={[
                  { label: "Shared Device Penalty", value: algo.shared_device_persons > 1 ? 0.35 : 0, formatted: algo.shared_device_persons > 1 ? "+0.35" : "0.00", color: "#e11d48" },
                  { label: "Untrusted Device Penalty", value: algo.untrusted_devices * 0.25, formatted: `+${(algo.untrusted_devices * 0.25).toFixed(2)}`, color: "#f59e0b" },
                  { label: "Geo-Jump Velocity", value: Math.min(0.3, algo.geo_jump_count * 0.08), formatted: `+${Math.min(0.3, algo.geo_jump_count * 0.08).toFixed(2)}`, color: "#8b5cf6" },
                  { label: "Late-Night Spike (>15%)", value: algo.late_night_ratio > 0.15 ? 0.2 : 0, formatted: algo.late_night_ratio > 0.15 ? "+0.20" : "0.00", color: "#ec4899" },
                ]}
              />
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}

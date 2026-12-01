import { annualCouponPerBond, yearsToMaturity, ytm, type Bond } from "@/lib/bonds";
import { money } from "@/lib/format";
import { rate } from "./format";

const n2 = (v: number) => money(v, "SGD", { decimals: 2 });

/** The approximation, written out, then (for a bond) with its numbers in. */
export function YtmFormula({ bond, asOf }: { bond?: Bond; asOf: string }) {
  const lines: string[] = [];
  if (bond) {
    const C = annualCouponPerBond(bond);
    const P = bond.pricePaid;
    const n = yearsToMaturity(bond, asOf);
    const y = ytm(bond, asOf);
    if (y !== null) {
      const face = bond.denomination;
      const F = money(face, "SGD", { decimals: 0 });
      lines.push(
        `= (${n2(C)} + (${F} − ${n2(P)}) ÷ ${n.toFixed(2)}) ÷ ((${F} + ${n2(P)}) ÷ 2)`,
        `= (${n2(C)} ${face - P < 0 ? "−" : "+"} ${n2(Math.abs((face - P) / n))}) ÷ ${n2((face + P) / 2)}`,
        `= ${rate(y)}`,
      );
    }
  }

  return (
    <div>
      <div className="overflow-x-auto rounded-lg border border-line bg-white/[0.02] px-4 py-3">
        <p className="mono whitespace-nowrap text-[13px] text-ink">YTM ≈ (C + (F − P) ÷ n) ÷ ((F + P) ÷ 2)</p>
        {lines.map((line) => (
          <p key={line} className="mono mt-1 whitespace-nowrap text-[13px] text-ink-2">
            {line}
          </p>
        ))}
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-[12.5px] text-ink-2 sm:grid-cols-2">
        <div>
          <dt className="inline font-medium text-ink">C</dt>
          <dd className="inline"> annual coupon per bond{bond ? ` (${n2(annualCouponPerBond(bond))})` : ""}</dd>
        </div>
        <div>
          <dt className="inline font-medium text-ink">F</dt>
          <dd className="inline">
            {" "}
            face value per bond{bond ? ` (${money(bond.denomination, "SGD", { decimals: 0 })})` : ""}
          </dd>
        </div>
        <div>
          <dt className="inline font-medium text-ink">P</dt>
          <dd className="inline"> price paid per bond{bond ? ` (${n2(bond.pricePaid)})` : ""}</dd>
        </div>
        <div>
          <dt className="inline font-medium text-ink">n</dt>
          <dd className="inline">
            {" "}
            years to maturity{bond ? ` (${yearsToMaturity(bond, asOf).toFixed(2)})` : ""}
          </dd>
        </div>
      </dl>
    </div>
  );
}

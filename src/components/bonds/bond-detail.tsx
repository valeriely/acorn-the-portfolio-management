"use client";

import { Drawer } from "@/components/equity/equity-views";
import { Pencil, Trash } from "@/components/ui/icons";
import { Tag, Ticker } from "@/components/ui/primitives";
import {
  annualIncome,
  faceTotal,
  isMatured,
  paymentSchedule,
  yearsToMaturity,
  ytm,
  type Bond,
} from "@/lib/bonds";
import { money, shortDate } from "@/lib/format";
import { amount, rate } from "./format";
import { YtmFormula } from "./ytm-formula";

/** Payments listed before the rest are folded away. */
const SHOWN_PAYMENTS = 8;

export function BondDetail({
  bond,
  asOf,
  onClose,
  onEdit,
  onDelete,
}: {
  bond: Bond;
  asOf: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const matured = isMatured(bond, asOf);
  const years = yearsToMaturity(bond, asOf);
  const payments = paymentSchedule(bond, asOf);
  const ccy = bond.currency;
  // Fold the list only when it saves real space; "and 1 more" would hide the
  // payment that matters most (the face value coming back).
  const shown = payments.length <= SHOWN_PAYMENTS + 2 ? payments : payments.slice(0, SHOWN_PAYMENTS);

  return (
    <Drawer title={`${bond.code} · ${bond.issuer}`} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2.5">
        <Ticker symbol={bond.code} />
        <h2 className="text-[17px] font-semibold text-ink">{bond.issuer}</h2>
        <Tag tone="muted">{ccy}</Tag>
        {matured && <Tag tone="muted">Matured</Tag>}
      </div>
      <p className="mt-1.5 text-[13px] text-ink-2">
        {bond.quantity} bond{bond.quantity === 1 ? "" : "s"} of {amount(bond.denomination, ccy)} ·{" "}
        {amount(faceTotal(bond), ccy)} face value · coupons {bond.couponFrequency === 2 ? "twice a year" : "once a year"}
      </p>
      <p className="mt-1 text-[13px] text-ink-2">
        Held since {shortDate(bond.purchaseDate)}
        {bond.isin && (
          <>
            {" "}
            · ISIN <span className="mono text-ink">{bond.isin}</span>
          </>
        )}
        {bond.lookupSource && ` · terms from ${bond.lookupSource}`}
      </p>
      {bond.callable && (
        <p className="mt-1 text-[13px] text-ink-2">
          {bond.nextCallDate ? `Callable from ${shortDate(bond.nextCallDate)}.` : "Callable."} It may be repaid early.
        </p>
      )}

      <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Coupon rate" value={rate(bond.couponRate)} sub={`${amount(annualIncome(bond), ccy, 2)} a year`} />
        <Stat
          label="Yield to maturity"
          value={matured ? "—" : rate(ytm(bond, asOf))}
          sub={`Paid ${money(bond.pricePaid, ccy, { decimals: 2 })} a bond`}
          tone="text-bond-ytm"
        />
        <Stat
          label="Maturity"
          value={shortDate(bond.maturityDate)}
          sub={matured ? "Matured" : `${years.toFixed(1)} years left · ${amount(faceTotal(bond), ccy)} back`}
        />
      </dl>

      {!matured && (
        <section className="mt-6">
          <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">How the yield is worked out</h3>
          <div className="mt-2.5">
            <YtmFormula bond={bond} asOf={asOf} />
          </div>
        </section>
      )}

      <section className="mt-6">
        <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">Next payments</h3>
        {payments.length === 0 ? (
          <p className="mt-2 text-[13px] text-ink-2">Nothing left to pay. This bond has matured.</p>
        ) : (
          <table className="mt-2 w-full text-[13px]">
            <caption className="sr-only">Payments still to come for {bond.code}, in {ccy}</caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">Date</th>
                <th scope="col">What</th>
                <th scope="col">Amount</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.date} className="border-b border-line-faint last:border-b-0">
                  <td className="tnum py-2.5 pr-3 text-ink-2">{shortDate(p.date)}</td>
                  <td className="py-2.5 pr-3 text-ink-2">
                    {p.principal > 0 ? "Final coupon + face value" : "Coupon"}
                  </td>
                  <td className="tnum py-2.5 text-right text-ink">{amount(p.coupon + p.principal, ccy, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {payments.length > shown.length && (
          <p className="mt-2 text-[12.5px] text-ink-2">
            And {payments.length - shown.length} more, through {shortDate(bond.maturityDate)}.
          </p>
        )}
      </section>

      <div className="mt-8 flex flex-wrap gap-2 border-t border-line pt-5">
        <button type="button" className="btn max-sm:h-11" onClick={onEdit}>
          <Pencil />
          Edit
        </button>
        <button type="button" className="btn btn-danger max-sm:h-11" onClick={onDelete}>
          <Trash />
          Remove
        </button>
      </div>
    </Drawer>
  );
}

function Stat({ label, value, sub, tone = "text-ink" }: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <dt className="eyebrow">{label}</dt>
      <dd className={`figure mt-2 text-[20px] font-semibold ${tone}`}>{value}</dd>
      <dd className="mt-1 text-[12.5px] text-ink-2">{sub}</dd>
    </div>
  );
}

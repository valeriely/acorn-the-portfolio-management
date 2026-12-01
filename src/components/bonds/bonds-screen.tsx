"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { useAction, usePortfolio } from "@/components/data-context";
import { ConfirmDialog } from "@/components/ui/modal";
import { PersonaSwitch, type SwitchOption } from "@/components/analysis/mode-switch";
import { EmptyState, PageHeader, Panel, PrimaryAction, Skeleton } from "@/components/ui/primitives";
import { ladder, ladderPlan, next12Months, portfolioTotals, todayIso, type Bond } from "@/lib/bonds";
import { BondDetail } from "./bond-detail";
import { useBondDialog } from "./bond-dialog-provider";
import { LadderView } from "./ladder-view";
import { LedgerView } from "./ledger-view";

type View = "harvest" | "stash";

/* Line icons in the switch's style: 16px, stroke currentColor, 1.8. */
const LadderIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20h16M6 20v-5M10 20V11M14 20V8M18 20V5" />
  </svg>
);

const HoldingsIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <path d="M3.5 9.5h17M3.5 14.5h17M9 9.5v10" />
  </svg>
);

const VIEWS: Array<SwitchOption<View>> = [
  { key: "harvest", Icon: LadderIcon, persona: "Harvest", short: "Harvest", description: "When it comes back" },
  { key: "stash", Icon: HoldingsIcon, persona: "Stash", short: "Stash", description: "What you've stored" },
];

const DESCRIPTIONS: Record<View, string> = {
  harvest: "See when your bonds pay you back, and how much interest you'll get before then.",
  stash: "All your bonds, and what each one earns if you keep it until it matures.",
};

export function BondsScreen() {
  const { store, market, loading } = usePortfolio();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // "holdings" and "ladder" were the views' earlier names; old links still work.
  const requested = params.get("view");
  const view: View = requested === "stash" || requested === "holdings" ? "stash" : "harvest";

  const [detailId, setDetailId] = useState<string | null>(null);
  const bondDialog = useBondDialog();
  const [deleting, setDeleting] = useState<Bond | null>(null);
  const { run, pending } = useAction();

  const setView = useCallback(
    (next: View) => {
      const search = new URLSearchParams(params.toString());
      search.set("view", next);
      router.replace(`${pathname}?${search.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );

  const asOf = todayIso();
  const bonds = useMemo(() => store?.bonds ?? [], [store]);
  const fx = market?.fx;
  const data = useMemo(
    () => ({
      totals: portfolioTotals(bonds, asOf, fx),
      years: ladder(bonds, asOf, fx),
      months: next12Months(bonds, asOf, fx),
      plan: ladderPlan(bonds, asOf, fx),
    }),
    [bonds, asOf, fx],
  );

  const detail = detailId ? bonds.find((b) => b.id === detailId) ?? null : null;
  const openBond = useCallback((id: string) => setDetailId(id), []);
  // While the edit or remove dialog sits over the drawer, Escape closes only
  // the dialog.
  const dialogOpen = bondDialog.isOpen || deleting !== null;
  const closeDetail = useCallback(() => {
    if (!dialogOpen) setDetailId(null);
  }, [dialogOpen]);

  const remove = async () => {
    if (!deleting) return;
    const ok = await run((send) => send(`/api/bonds/${deleting.id}`, "DELETE"), {
      success: `${deleting.code} removed`,
    });
    if (ok) {
      setDeleting(null);
      setDetailId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Bonds"
        titleAside={<PersonaSwitch label="Bonds view" options={VIEWS} value={view} onChange={setView} />}
        description={DESCRIPTIONS[view]}
        actions={<PrimaryAction onClick={bondDialog.openAdd}>Add bond</PrimaryAction>}
      />

      {loading || !store ? (
        <Panel>
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-4 h-[220px] w-full" />
        </Panel>
      ) : bonds.length === 0 ? (
        <Panel>
          <EmptyState
            title="No bonds yet"
            description="Add a bond to see how much it pays you and when you get your money back."
            action={
              <PrimaryAction onClick={bondDialog.openAdd}>Add bond</PrimaryAction>
            }
          />
        </Panel>
      ) : view === "harvest" ? (
        <LadderView
          years={data.years}
          months={data.months}
          totals={data.totals}
          plan={data.plan}
          asOf={asOf}
          onOpenBond={openBond}
        />
      ) : (
        <LedgerView bonds={bonds} totals={data.totals} asOf={asOf} onOpenBond={openBond} />
      )}

      {detail && (
        <BondDetail
          bond={detail}
          asOf={asOf}
          onClose={closeDetail}
          onEdit={() => bondDialog.openEdit(detail)}
          onDelete={() => setDeleting(detail)}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => void remove()}
        pending={pending}
        title={`Remove ${deleting?.code ?? "bond"}?`}
        body="It comes out of your ladder, income and yield straight away. This can't be undone."
        confirmLabel="Remove bond"
      />
    </div>
  );
}

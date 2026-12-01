"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { usePortfolio } from "@/components/data-context";
import { todayIso, type Bond } from "@/lib/bonds";
import { BondDialog } from "./bond-dialog";

/* One Add/Edit bond form for the whole app, like the transaction form: the
   Bonds page, the Transactions list and the "Bond" choice in Add transaction
   all open this same one. */

interface BondDialogApi {
  openAdd: () => void;
  openEdit: (bond: Bond) => void;
  /** True while the form is showing (the Bonds drawer leaves Escape to it). */
  isOpen: boolean;
}

const BondDialogContext = createContext<BondDialogApi | null>(null);

export function BondDialogProvider({ children }: { children: ReactNode }) {
  const { store } = usePortfolio();
  const [editing, setEditing] = useState<Bond | "new" | null>(null);

  const openAdd = useCallback(() => setEditing("new"), []);
  const openEdit = useCallback((bond: Bond) => setEditing(bond), []);
  const api = useMemo(() => ({ openAdd, openEdit, isOpen: editing !== null }), [openAdd, openEdit, editing]);

  return (
    <BondDialogContext.Provider value={api}>
      {children}
      <BondDialog
        open={editing !== null}
        bond={editing === "new" ? undefined : editing ?? undefined}
        bonds={store?.bonds ?? []}
        asOf={todayIso()}
        onClose={() => setEditing(null)}
      />
    </BondDialogContext.Provider>
  );
}

export function useBondDialog() {
  const ctx = useContext(BondDialogContext);
  if (!ctx) throw new Error("useBondDialog must be used inside BondDialogProvider");
  return ctx;
}

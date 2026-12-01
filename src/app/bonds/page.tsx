import { Suspense } from "react";
import { BondsScreen } from "@/components/bonds/bonds-screen";

export default function BondsPage() {
  // The selected view lives in the URL (?view=), which needs a Suspense
  // boundary for useSearchParams.
  return (
    <Suspense fallback={null}>
      <BondsScreen />
    </Suspense>
  );
}

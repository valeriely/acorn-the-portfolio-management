import os from "node:os";
import { OverviewPage } from "@/components/overview/overview-page";

export const dynamic = "force-dynamic";

/**
 * The greeting's name: ACORN_NAME if set, otherwise this computer's account
 * name, capitalised. Skipped for generic service accounts on a server.
 */
function ownerName(): string | null {
  const fromEnv = process.env.ACORN_NAME?.trim();
  if (fromEnv) return fromEnv;
  try {
    const user = os.userInfo().username;
    if (!user || /^(root|admin|user|node|app|www-data|vercel)$/i.test(user)) return null;
    return user.charAt(0).toUpperCase() + user.slice(1);
  } catch {
    return null;
  }
}

export default function Page() {
  return <OverviewPage name={ownerName()} />;
}

import type { Metadata, Viewport } from "next";
import { BondDialogProvider } from "@/components/bonds/bond-dialog-provider";
import { PortfolioProvider } from "@/components/data-context";
import { AppShell } from "@/components/shell";
import { TransactionDialogProvider } from "@/components/transactions/transaction-dialog";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

export const metadata: Metadata = {
  title: "Acorn — Portfolio",
  description: "A consolidated view of your stocks, ETFs and employer equity, valued in SGD.",
};

export const viewport: Viewport = {
  themeColor: "#0a0a0b",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ToastProvider>
          <PortfolioProvider>
            {/* The bond form sits outside the transaction form, so "Bond" in
                Add transaction can hand over to it. */}
            <BondDialogProvider>
              <TransactionDialogProvider>
                <AppShell>{children}</AppShell>
              </TransactionDialogProvider>
            </BondDialogProvider>
          </PortfolioProvider>
        </ToastProvider>
      </body>
    </html>
  );
}

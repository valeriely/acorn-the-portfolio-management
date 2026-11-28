import type { Metadata, Viewport } from "next";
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
            <TransactionDialogProvider>
              <AppShell>{children}</AppShell>
            </TransactionDialogProvider>
          </PortfolioProvider>
        </ToastProvider>
      </body>
    </html>
  );
}

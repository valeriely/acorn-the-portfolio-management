import { notFound } from "next/navigation";

/* Development-only design preview. The welcome screen itself is drawn by the
   app shell for this path; in a production build the page doesn't exist. */
export default function WelcomePreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return null;
}

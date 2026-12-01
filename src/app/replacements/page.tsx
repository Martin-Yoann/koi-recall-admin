import { Suspense } from "react";
import ReplacementWorkspace from "@/components/admin/replacements/replacement-workspace";
export default function Page() {
  return (
    <Suspense fallback={<p className="p-8">Loading replacement workspace…</p>}>
      <ReplacementWorkspace />
    </Suspense>
  );
}

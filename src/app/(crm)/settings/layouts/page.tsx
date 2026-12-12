import Link from "next/link";
import { Card } from "@/components/ui";

export default function LayoutsPage() {
  return (
    <div className="max-w-[920px]">
      <Card title="Page layouts">
        <p className="text-sm text-gray-600">
          The drag-and-drop layout editor (record tabs, sections, moving fields) is planned for a later build step. Its data model is
          already in place (<code>PageLayout</code>). For now, every record page shows its standard fields and all your{" "}
          <Link href="/settings/fields" className="text-indigo-600">custom fields</Link> in the Details card.
        </p>
      </Card>
    </div>
  );
}

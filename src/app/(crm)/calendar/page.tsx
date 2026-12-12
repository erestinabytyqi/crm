import { Card, PageHeader } from "@/components/ui";

export default function Page() {
  return (
    <>
      <PageHeader title="Calendar" />
      <Card>
        <p className="text-sm text-gray-600">Week view with meetings, calls and follow-ups, synced with Google or Outlook Calendar. Its data model (CalendarEvent) is ready; the screen comes in a later build step.</p>
      </Card>
    </>
  );
}

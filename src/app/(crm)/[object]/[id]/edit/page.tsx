import { redirect } from "next/navigation";

// Editing happens on the record page itself now.
export default async function EditRedirect({ params }: { params: Promise<{ object: string; id: string }> }) {
  const { object, id } = await params;
  redirect(`/${object}/${id}?edit=1`);
}

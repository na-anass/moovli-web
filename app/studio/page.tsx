import { redirect } from "next/navigation";

// /studio has no page of its own — send it to the dashboard.
export default function StudioIndex() {
  redirect("/studio/dashboard");
}

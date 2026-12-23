import { redirect } from "next/navigation";

// /instructor has no page of its own — send it to the dashboard.
export default function InstructorIndex() {
  redirect("/instructor/dashboard");
}

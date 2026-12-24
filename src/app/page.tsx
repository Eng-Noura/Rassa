import { redirect } from "next/navigation";

// Root URL → project list. Logged-out visitors are sent to /login by src/proxy.ts.
export default function Home() {
  redirect("/projects");
}

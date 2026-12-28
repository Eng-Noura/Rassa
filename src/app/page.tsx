import { redirect } from "next/navigation";

// The site root has no screen of its own: signed-out visitors are sent to /login by the proxy.
export default function Home() {
  redirect("/projects");
}

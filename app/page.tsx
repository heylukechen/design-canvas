import { redirect } from "next/navigation"

// The canvas is the app. Put your own pages beside it and drop this redirect.
export default function Home() {
  redirect("/canvas")
}

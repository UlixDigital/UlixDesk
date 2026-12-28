import { notFound } from "next/navigation";

// Without this, an unknown `/portal/*` URL reaches the root not-found page, which
// asks for a staff session and so sends customers to the staff sign-in.
export default function PortalMissingPage() {
  notFound();
}

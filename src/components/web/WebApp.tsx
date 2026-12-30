"use client";

import dynamic from "next/dynamic";

/**
 * Next.js website host for the shared SPA. The client uses BrowserRouter, which
 * needs `document`, so rendering it on the server fails the request with a 500.
 */
const FoodTrackerApp = dynamic(
  () => import("@food-tracker/client").then((mod) => mod.FoodTrackerApp),
  { ssr: false },
);

export function WebApp() {
  return <FoodTrackerApp authMode="cookie" baseUrl="" />;
}

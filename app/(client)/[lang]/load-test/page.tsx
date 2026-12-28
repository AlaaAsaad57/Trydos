import React from "react";
import LoadTestClient from "./LoadTestClient";

// Opt out of Cache Components prerendering (matches loginDemo / products routes)
export const instant = false;

export const metadata = {
  title: "Live Load Test | Trydos",
  description: "Synchronized multi-user load testing room for Trydos.",
};

export default function LoadTestPage() {
  return <LoadTestClient />;
}

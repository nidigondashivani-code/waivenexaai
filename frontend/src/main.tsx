import * as React from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";
import { createAppRouter } from "@/routes";
import { preloadDashboardSession } from "@/controllers/providers/auth-provider";
import "@/assets/styles/fonts.css";
import "@/assets/styles/globals.css";

if (location.pathname === "/dashboard" || location.pathname.startsWith("/dashboard/")) preloadDashboardSession();
const router = createAppRouter();

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
);

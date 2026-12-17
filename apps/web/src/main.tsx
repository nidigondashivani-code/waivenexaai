import * as React from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";
import { createAppRouter } from "@/controllers/routes";
import "@/views/assets/styles/fonts.css";
import "@/views/assets/styles/globals.css";

const router = createAppRouter();

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
);

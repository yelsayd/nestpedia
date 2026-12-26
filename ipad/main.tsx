import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import HomePage from "../app/page";
import ParentPage from "../app/parent/page";
import ReadPage from "../app/read/page";
import "../app/globals.css";
import { attachNative } from "../device/attach-native";
import { installDeviceRuntime } from "../device/install";
import { currentHref, startNavBus, subscribe } from "./nav-bus";

function Screen() {
  const [href, setHref] = useState(currentHref);
  useEffect(() => subscribe(() => setHref(currentHref())), []);
  const path = href.split("?")[0];
  if (path === "/parent") return <ParentPage />;
  if (path === "/read") return <ReadPage />;
  return <HomePage />;
}

async function boot() {
  await attachNative();
  installDeviceRuntime();
  startNavBus();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Screen />
    </StrictMode>,
  );
}

void boot();


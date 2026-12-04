import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import SnapshotApp from "./SnapshotApp";
import "./styles.css";

const Application = import.meta.env.VITE_PUBLIC_DEMO === "true" ? SnapshotApp : App;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Application />
  </React.StrictMode>,
);

import React from "react";
import ReactDOM from "react-dom/client";
import { ThemeProvider } from "@mui/material/styles";
import TripDesk from "./TripDesk";
import { theme } from "./muiTheme";
import "./layout.css";
import "./workbench.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider theme={theme}>
      <TripDesk />
    </ThemeProvider>
  </React.StrictMode>,
);

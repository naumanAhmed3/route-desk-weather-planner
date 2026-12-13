import { createTheme } from "@mui/material/styles";

export const theme = createTheme({
  palette: {
    primary: { main: "#efb855", dark: "#d89b39", contrastText: "#142f35" },
    text: { primary: "#20363a", secondary: "#607376" },
    background: { default: "#f6f4ee", paper: "#ffffff" },
    error: { main: "#b83f45" },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily:
      'Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    button: { textTransform: "none", fontWeight: 650, letterSpacing: 0 },
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: { boxShadow: "none", borderRadius: 8, minHeight: 42 },
      },
    },
    MuiTextField: { defaultProps: { size: "small", fullWidth: true } },
    MuiOutlinedInput: {
      styleOverrides: { root: { background: "#fff", borderRadius: 8 } },
    },
    MuiToggleButton: {
      styleOverrides: { root: { textTransform: "none", fontWeight: 650 } },
    },
  },
});

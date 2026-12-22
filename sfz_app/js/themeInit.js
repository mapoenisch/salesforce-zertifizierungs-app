try {
  const raw = localStorage.getItem("salesforce-trainer-settings") ?? localStorage.getItem("sfz-app-settings");
  const theme = raw && JSON.parse(raw)?.theme;
  document.documentElement.dataset.theme = theme === "light" || theme === "dark"
    ? theme
    : matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
} catch {}

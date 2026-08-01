/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Professional, light "enterprise internal tools" palette.
        slate: {
          25: "#FAFBFC",
        },
        brand: {
          50: "#EFF4FF",
          100: "#DCE7FF",
          500: "#3B5FE0",
          600: "#2E4FCC",
          700: "#25409E",
        },
        success: {
          50: "#ECFDF5",
          500: "#059669",
          700: "#047857",
        },
        warning: {
          50: "#FFFBEB",
          500: "#D97706",
          700: "#B45309",
        },
        danger: {
          50: "#FEF2F2",
          500: "#DC2626",
          700: "#B91C1C",
        },
      },
      fontFamily: {
        display: ["'Inter'", "system-ui", "sans-serif"],
        body: ["'Inter'", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(16,24,40,0.06), 0 1px 3px rgba(16,24,40,0.10)",
      },
    },
  },
  plugins: [],
};

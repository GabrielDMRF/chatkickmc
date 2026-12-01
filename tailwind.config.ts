import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        kick: "#53FC18",
        ink: "#09090b",
      },
      boxShadow: {
        glow: "0 0 42px rgba(83, 252, 24, 0.12)",
      },
    },
  },
  plugins: [],
};

export default config;

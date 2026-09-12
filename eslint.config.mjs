import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const eslintConfig = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
      "docs/**",
    ],
  },
  ...coreWebVitals,
  ...typescript,
  {
    rules: {
      // Intentional patterns here (close drawers on navigation, sync
      // form state with server action results) legitimately set state
      // inside effects — the new hooks-v6 rule is too strict for them.
      "react-hooks/set-state-in-effect": "off",
    },
  },
];

export default eslintConfig;

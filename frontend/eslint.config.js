import js from '@eslint/js';
import globals from 'globals';
import eslintReact from '@eslint-react/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';

// Roughly what react-scripts checked during every build: ESLint's recommended
// rules, React's JSX rules (from @eslint-react, which supports ESLint 10;
// eslint-plugin-react doesn't yet) and the rules of hooks. `npm run lint` fails on
// warnings too, as react-scripts builds did in CI
export default [
  { ignores: ['build', 'coverage'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx}'],
    ...eslintReact.configs.recommended,
  },
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      globals: { ...globals.browser },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // The two hook rules react-scripts used. The plugin's newer
      // recommendations are for the React Compiler
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // Advice for the React Compiler; the forms that copy fetched data into
      // state this way are listed as a follow-up in docs/maintenence-plan.md
      '@eslint-react/set-state-in-effect': 'off',
      // Flags "$" before {expression}, which this shop uses for prices
      '@eslint-react/jsx-no-leaked-dollar': 'off',
      // As react-scripts: unused arguments and the rest of a destructure are fine
      'no-unused-vars': ['error', { args: 'none', ignoreRestSiblings: true }],
    },
  },
  {
    files: ['src/**/*.test.{js,jsx}', 'src/setupTests.js', 'src/testUtils.jsx'],
    languageOptions: {
      // Vitest's describe/test/expect/vi (globals: true in vite.config.js)
      globals: { ...globals.vitest, ...globals.node },
    },
  },
  {
    files: ['vite.config.js', 'eslint.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
];

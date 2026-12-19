import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

// Roughly what react-scripts checked during every build: ESLint's recommended
// rules, React's JSX rules and the rules of hooks. `npm run lint` fails on
// warnings too, as react-scripts builds did in CI
export default [
  { ignores: ['build', 'coverage'] },
  js.configs.recommended,
  react.configs.flat.recommended,
  react.configs.flat['jsx-runtime'],
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      globals: { ...globals.browser },
    },
    settings: { react: { version: 'detect' } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // The two hook rules react-scripts used. The plugin's newer
      // recommendations are for the React Compiler
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // As react-scripts: unused arguments and the rest of a destructure are fine
      'no-unused-vars': ['error', { args: 'none', ignoreRestSiblings: true }],
      // Props aren't typed in this project
      'react/prop-types': 'off',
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

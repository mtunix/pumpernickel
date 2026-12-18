// Prettier: npm run format writes, npm run format:check (in CI) checks. Set to the style the code had before it came in:
// no semicolons, single quotes, trailing commas. The width is 160, not the comments' 120: the code's lines ran past
// 120 often (JSX classes, calls), and 160 changed the fewest files. Prettier leaves comments as they are.
/** @type {import('prettier').Config} */
export default {
  semi: false,
  singleQuote: true,
  trailingComma: 'all',
  printWidth: 160,
  // YAML (the workflows, the compose file) and CSS keep their double quotes.
  overrides: [{ files: ['*.yml', '*.yaml', '*.css'], options: { singleQuote: false } }],
}

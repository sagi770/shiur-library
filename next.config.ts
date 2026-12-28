import type { NextConfig } from 'next'

// A static site: `npm run build` writes plain HTML, CSS and JS files to out/, and any web host can serve them.
// NEXT_PUBLIC_BASE_PATH is for a site that isn't at the root of its address, such as /shiur-library on GitHub Pages.
const config: NextConfig = {
  output: 'export',
  trailingSlash: true,
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
  agentRules: false,
  experimental: { agentUpgrade: false },
}

export default config

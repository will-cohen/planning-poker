import fs from 'fs'
import path from 'path'

// Must match vite.config.js's `server.port` — the dev layout links straight
// to the Vite dev server so the React app gets real HMR instead of a stale
// prebuilt bundle.
const VITE_DEV_SERVER_URL = 'http://localhost:5173'

export default function(eleventyConfig) {
  // Copy static assets
  eleventyConfig.addPassthroughCopy("public/**/*");
  
  // Copy redirect configuration files for deployment
  eleventyConfig.addPassthroughCopy("_redirects");

  // ELEVENTY_RUN_MODE is "serve"/"watch" under `eleventy --serve`, and
  // "build" for a one-off production build.
  const isDev = process.env.ELEVENTY_RUN_MODE !== 'build'

  // Tailwind's watcher always writes dist/styles.css to disk, dev or not.
  eleventyConfig.addWatchTarget("dist/styles.css");
  if (!isDev) {
    // Production build output only — in dev the Vite dev server serves src/
    // directly (with HMR) instead of writing files to dist/assets.
    eleventyConfig.addWatchTarget("dist/assets/");
  }

  // In dev, the Vite dev server resolves src/ modules itself; for a
  // production build, dist/assets/.vite/manifest.json maps them to the
  // hashed filenames Vite actually wrote to disk.
  let viteManifest = {}
  if (!isDev) {
    const manifestPath = path.join(process.cwd(), 'dist/assets/.vite/manifest.json')
    try {
      if (fs.existsSync(manifestPath)) {
        viteManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'))
        console.log('✓ Vite manifest loaded for asset resolution')
      }
    } catch (e) {
      console.warn('⚠ Vite manifest not found, assets will use fallback naming')
    }
  }

  eleventyConfig.addGlobalData("isDev", isDev)
  eleventyConfig.addGlobalData("viteDevServerUrl", VITE_DEV_SERVER_URL)

  // Add filter to get bundle file from manifest (or the dev server URL)
  eleventyConfig.addFilter("viteAsset", function(name) {
    if (isDev) {
      return `${VITE_DEV_SERVER_URL}/${name}`
    }
    if (!viteManifest[name]) {
      console.warn(`Asset ${name} not found in manifest, using fallback`)
      return `/assets/${name}`
    }
    return `/assets/${viteManifest[name].file}`
  })

  eleventyConfig.setServerOptions({
  middleware: [
    (req, res, next) => {
      if (req.url.startsWith('/app/') && !req.url.includes('.')) {
        req.url = '/app/index.html'
      }
      next()
    },
  ],
})
  
  return {
    dir: {
      input: "11ty",
      output: "dist",
      includes: "_includes",
      layouts: "_layouts",
    },
    templateFormats: ["md", "html", "njk"],
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
};

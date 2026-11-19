const path = require("path");
const { version } = require("./package.json");

module.exports = {
  reactStrictMode: true,
  transpilePackages: ["@repo/ui"],
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../../"),
  cacheMaxMemorySize: 32 * 1024 * 1024,
  experimental: {
    isrFlushToDisk: false,
  },
  // The only <Image> usage is an inline SVG (larry_obrien.svg), which Next
  // serves unoptimized anyway. Disabling the optimizer keeps sharp/libvips
  // (~16MB) out of the runtime image.
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/:file(larry_obrien.svg|basketball_favicon.png)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, stale-while-revalidate=86400",
          },
        ],
      },
    ];
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: process.env.NEXT_PUBLIC_APP_VERSION || version,
  },
};

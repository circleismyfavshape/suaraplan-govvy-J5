/** @type {import('next').NextConfig} */
const config = {
  devIndicators: false,
  // S3 serves the exported UI. API Gateway handles /chat and /pulse there,
  // so only include the .tsx pages, excluding server-only route.ts files.
  ...(process.env.STATIC_EXPORT === "1" && {
    output: "export",
    pageExtensions: ["tsx"],
  }),
};

export default config;

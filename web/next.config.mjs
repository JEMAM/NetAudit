/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  ...(process.env.NETAUDIT_STANDALONE === "1" ? { output: "standalone" } : {}),
};

export default nextConfig;

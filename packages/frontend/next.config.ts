/** @type {import('next').NextConfig} */
const nextConfig = {
  reactCompiler: true,

  transpilePackages: ['@shared'],

  reactStrictMode: true,

  typescript: {
    ignoreBuildErrors: false,
  },
};

export default nextConfig;

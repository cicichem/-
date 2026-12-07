import path from 'node:path';
import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  allowedDevOrigins: ['127.0.0.1'],
  webpack(config, { webpack }) {
    config.resolve.alias['shizhi-runtime-env'] = path.resolve(process.cwd(), 'lib/standalone-env.mjs');
    config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^cloudflare:workers$/, path.resolve(process.cwd(), 'lib/standalone-env.mjs')));
    return config;
  },
};
export default nextConfig;

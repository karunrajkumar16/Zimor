/** @type {import('next').NextConfig} */
const CLOUDINARY_CLOUD_NAME = (
  process.env.CLOUDINARY_CLOUD_NAME ||
  process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ||
  'kbeyfu3d'
).trim();

const isDev = process.env.NODE_ENV !== 'production';

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://connect.facebook.net https://*.razorpay.com https://accounts.google.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https://res.cloudinary.com https://www.facebook.com https://lh3.googleusercontent.com https://images.unsplash.com https://*.razorpay.com",
  "media-src 'self' blob: data: https://res.cloudinary.com https://assets.mixkit.co",
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src 'self' https://www.facebook.com https://connect.facebook.net https://graph.facebook.com https://*.razorpay.com https://api.cloudinary.com https://res.cloudinary.com https://accounts.google.com https://oauth2.googleapis.com${isDev ? ' http://localhost:5001 http://127.0.0.1:5001 ws://localhost:3000 ws://127.0.0.1:3000' : ''}`,
  "frame-src 'self' https://*.razorpay.com https://accounts.google.com https://www.facebook.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://www.facebook.com https://*.razorpay.com https://accounts.google.com",
  "frame-ancestors 'self'",
].join('; ');

const nextConfig = {
  compress: true,
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  allowedDevOrigins: ['192.168.0.103', '192.168.0.104', 'localhost:3000'],
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
  async rewrites() {
    return [
      {
        source: '/media/image/:w(w_\\d+)/:ver(v\\d+)/zimor/:assetPath*',
        destination: `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/image/upload/f_auto,q_auto,:w,c_limit/:ver/zimor/:assetPath*`,
      },
      {
        source: '/media/image/:w(w_\\d+)/zimor/:assetPath*',
        destination: `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/image/upload/f_auto,q_auto,:w,c_limit/zimor/:assetPath*`,
      },
      {
        source: '/media/image/:ver(v\\d+)/zimor/:assetPath*',
        destination: `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/image/upload/f_auto,q_auto/:ver/zimor/:assetPath*`,
      },
      {
        source: '/media/image/zimor/:assetPath*',
        destination: `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/image/upload/f_auto,q_auto/zimor/:assetPath*`,
      },
      {
        source: '/media/video/:ver(v\\d+)/zimor/:assetPath*',
        destination: `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/video/upload/f_auto,q_auto,vc_auto/:ver/zimor/:assetPath*`,
      },
      {
        source: '/media/video/zimor/:assetPath*',
        destination: `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/video/upload/f_auto,q_auto,vc_auto/zimor/:assetPath*`,
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/profession',
        destination: '/shop?section=profession#profession',
        permanent: true,
      },
      {
        source: '/admin/about-media',
        destination: '/admin/visual-media?tab=about',
        permanent: false,
      },
    ];
  },
  images: {
    loader: 'custom',
    loaderFile: './src/lib/imageLoader.ts',
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [390, 640, 768, 1080, 1280, 1920],
    imageSizes: [32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 2592000, // 30 days
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/media/image/:path*',
        headers: [
          {
            key: 'Vary',
            value: 'Accept',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/media/video/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/:all*(svg|jpg|png|webp|avif|mp4|ico)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/admin/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/account/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/checkout/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/cart',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/wishlist',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: CONTENT_SECURITY_POLICY,
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
        ],
      },
    ];
  },
};

export default nextConfig;

export default {
  poweredByHeader: false,
  devIndicators: false,
  async redirects() {
    return [{ source: "/", destination: "/request-service", permanent: false }];
  },
};

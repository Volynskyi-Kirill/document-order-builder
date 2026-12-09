export default {
  experimental: { useTypeScriptCli: false, agentUpgrade: "security" },
  logging: { incomingRequests: { ignore: [/^\/api\/search(?:\?|$)/] } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

module.exports = ({ config }) => {
  const raw = (process.env.EXPO_BASE_URL || process.env.EXPO_PUBLIC_BASE_URL || '').trim();
  const clean = raw.replace(/^\/+|\/+$/g, '');
  if (!clean) return config;
  const baseUrl = `/${clean}`;
  return {
    ...config,
    experiments: {
      ...(config.experiments || {}),
      baseUrl,
    },
  };
};

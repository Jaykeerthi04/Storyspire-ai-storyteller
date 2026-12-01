module.exports = {
  expo: {
    name: 'Storyspire',
    slug: 'storyspire',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/images/icon.png',
    scheme: 'myapp',
    userInterfaceStyle: 'automatic',
    newArchEnabled: true,
    ios: {
      supportsTablet: true,
      infoPlist: {
        CFBundleDisplayName: 'Storyspire',
      },
    },
    web: {
      bundler: 'metro',
      output: 'single',
      favicon: './assets/images/favicon.png',
    },
    plugins: ['expo-router', 'expo-font', 'expo-web-browser'],
    android: {
      package: 'com.storyspire.app',
    },
    experiments: {
      typedRoutes: true,
    },
    extra: {
      eas: {
        projectId: 'bc9bf621-2f51-4aee-aba4-173075af8ff7',
      },
    },
  },
};

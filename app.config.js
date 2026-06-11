const appJson = require('./app.json');

module.exports = {
  expo: {
    ...appJson.expo,
    ios: {
      ...appJson.expo.ios,
      infoPlist: {
        NSLocationWhenInUseUsageDescription:
          'Permite registrar tu ubicación GPS durante la inspección de campo.',
      },
    },
    android: {
      ...appJson.expo.android,
      package: 'com.lostres.tecnicomovil',
      versionCode: 1,
      /** APIs del proyecto usan http://IP:4000 y :4001 en LAN */
      usesCleartextTraffic: true,
      permissions: [
        'ACCESS_COARSE_LOCATION',
        'ACCESS_FINE_LOCATION',
        'CAMERA',
        'READ_MEDIA_IMAGES',
        'READ_EXTERNAL_STORAGE',
      ],
    },
    plugins: [
      [
        'expo-image-picker',
        {
          cameraPermission:
            'Permite tomar fotos de inspección para adjuntarlas al expediente.',
          photosPermission:
            'Permite elegir imágenes de la galería para el expediente.',
        },
      ],
      [
        'expo-location',
        {
          locationAlwaysAndWhenInUsePermission:
            'Permite registrar tu ubicación GPS durante la inspección de campo.',
          locationWhenInUsePermission:
            'Permite registrar tu ubicación GPS durante la inspección de campo.',
        },
      ],
    ],
    extra: {
      apiHost: process.env.EXPO_PUBLIC_API_HOST || '192.168.0.7',
      hurtosGraphqlUrl: process.env.EXPO_PUBLIC_HURTOS_GRAPHQL_URL,
      empresarialGraphqlUrl: process.env.EXPO_PUBLIC_EMPRESARIAL_GRAPHQL_URL,
      dmsApiUrl: process.env.EXPO_PUBLIC_DMS_API_URL,
    },
  },
};

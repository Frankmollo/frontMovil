import Constants from 'expo-constants';
import { isRunningInExpoGo } from 'expo';

export type CoordenadasGps = {
  lat: number;
  lng: number;
};

type LocationModule = typeof import('expo-location');

let locationMod: LocationModule | null = null;

async function getLocationModule(): Promise<LocationModule> {
  if (!locationMod) {
    locationMod = await import('expo-location');
  }
  return locationMod;
}

export function mapsUrlDesdeCoords(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

function mensajeExpoGoDesactualizado(): string {
  const sdk = Constants.expoConfig?.sdkVersion ?? '54';
  return (
    `Expo Go no coincide con el proyecto (SDK ${sdk}).\n\n` +
    '1. Actualiza **Expo Go** en Play Store / App Store.\n' +
    '2. Cierra Expo Go por completo (no solo minimizar).\n' +
    '3. En la PC: npx expo start --clear --port 8082 --lan\n' +
    '4. Abre de nuevo exp://TU_IP:8082 desde Expo Go.\n' +
    '5. Acepta el permiso de ubicación cuando lo pida.'
  );
}

function asegurarApiLocation(Location: LocationModule): void {
  if (
    typeof Location.requestForegroundPermissionsAsync !== 'function' ||
    typeof Location.getCurrentPositionAsync !== 'function'
  ) {
    throw new Error(
      isRunningInExpoGo() ? mensajeExpoGoDesactualizado() : 'Módulo de ubicación no disponible.'
    );
  }
}

/** Obtiene la ubicación actual del dispositivo (GPS). */
export async function obtenerUbicacionMovil(): Promise<CoordenadasGps> {
  const Location = await getLocationModule();
  asegurarApiLocation(Location);

  const gpsActivo = await Location.hasServicesEnabledAsync();
  if (!gpsActivo) {
    throw new Error('Activa el GPS / ubicación en la configuración de tu teléfono.');
  }

  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    throw new Error(
      'Permiso de ubicación denegado. Ve a Ajustes → Apps → Expo Go → Permisos → Ubicación y actívalo.'
    );
  }

  const pos = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });

  return {
    lat: parseFloat(pos.coords.latitude.toFixed(6)),
    lng: parseFloat(pos.coords.longitude.toFixed(6)),
  };
}

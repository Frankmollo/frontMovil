import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import ErrorBoundary from './src/components/ErrorBoundary';
import LoginScreen from './src/screens/LoginScreen';
import TecnicoHomeScreen from './src/screens/TecnicoHomeScreen';
import ExpedienteDetalleScreen from './src/screens/ExpedienteDetalleScreen';
import { getStoredUser, logout } from './src/services/auth.service';
import type { RootStackParamList } from './src/navigation/types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  const [boot, setBoot] = useState<{
    ready: boolean;
    route: 'Login' | 'TecnicoHome';
  } | null>(null);

  useEffect(() => {
    let activo = true;
    (async () => {
      try {
        const user = await getStoredUser();
        if (!activo) return;
        if (!user) {
          await logout();
          setBoot({ ready: true, route: 'Login' });
        } else {
          setBoot({ ready: true, route: 'TecnicoHome' });
        }
      } catch {
        if (activo) setBoot({ ready: true, route: 'Login' });
      }
    })();
    return () => {
      activo = false;
    };
  }, []);

  if (!boot?.ready) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0f0f1a' }}>
        <ActivityIndicator size="large" color="#f5a623" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <NavigationContainer>
          <Stack.Navigator
            initialRouteName={boot.route}
            screenOptions={{
              headerStyle: { backgroundColor: '#1a1a2e' },
              headerTintColor: '#f5a623',
              contentStyle: { backgroundColor: '#0f0f1a' },
            }}
          >
            <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
            <Stack.Screen name="TecnicoHome" component={TecnicoHomeScreen} />
            <Stack.Screen name="ExpedienteDetalle" component={ExpedienteDetalleScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

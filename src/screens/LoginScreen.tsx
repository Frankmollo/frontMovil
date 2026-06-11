import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { login } from '../services/auth.service';
import type { RootStackParamList } from '../navigation/types';

type Props = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'Login'>;
};

function getLoginErrorMessage(error: unknown): string {
  const err = error as {
    response?: { errors?: { message?: string }[] };
    message?: string;
  };
  const gqlMsg = err.response?.errors?.[0]?.message;
  if (gqlMsg) return gqlMsg;
  if (err.message?.includes('Network request failed')) {
    return 'Sin conexión al servidor. Celular y PC deben estar en la misma Wi-Fi.';
  }
  if (err.message) return err.message;
  return 'Error de conexión. Verifica Wi-Fi y que el servidor esté activo.';
}

export default function LoginScreen({ navigation }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Error', 'Por favor ingresa tu correo y contraseña');
      return;
    }

    setLoading(true);
    try {
      await login(email.trim().toLowerCase(), password);
      navigation.replace('TecnicoHome');
    } catch (error) {
      Alert.alert('Acceso denegado', getLoginErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.brand}>LOS TRES ERP</Text>
      <Text style={styles.title}>Técnico de Campo</Text>
      <Text style={styles.subtitle}>Acceso exclusivo para inspecciones en terreno</Text>

      <TextInput
        style={styles.input}
        placeholder="Correo electrónico"
        placeholderTextColor="#666"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        editable={!loading}
      />

      <TextInput
        style={styles.input}
        placeholder="Contraseña"
        placeholderTextColor="#666"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        editable={!loading}
      />

      <TouchableOpacity
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={handleLogin}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#1a1a2e" />
        ) : (
          <Text style={styles.buttonText}>Iniciar inspección</Text>
        )}
      </TouchableOpacity>

      <Text style={styles.hint}>
        Prueba: juan.tecnico@lostres.com{'\n'}Contraseña: tecnico123
      </Text>
      <Text style={styles.footer}>
        No uses superadmin aquí. Solo cuenta con rol técnico.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    backgroundColor: '#0f0f1a',
  },
  brand: {
    color: '#f5a623',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    textAlign: 'center',
    color: '#fff',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    color: '#888',
    marginBottom: 36,
  },
  input: {
    backgroundColor: '#1a1a2e',
    color: '#fff',
    padding: 15,
    borderRadius: 8,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#2a2a40',
  },
  button: {
    backgroundColor: '#f5a623',
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
    minHeight: 52,
    justifyContent: 'center',
  },
  buttonDisabled: { opacity: 0.7 },
  buttonText: {
    color: '#1a1a2e',
    fontSize: 16,
    fontWeight: 'bold',
  },
  hint: {
    color: '#888',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 20,
    lineHeight: 18,
  },
  footer: {
    color: '#555',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 16,
  },
});

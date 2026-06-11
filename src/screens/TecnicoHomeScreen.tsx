import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Linking,
  Alert,
} from 'react-native';
import { coordenadasClienteExpediente } from '../utils/ubicacion-expediente';
import { esExpedienteActivo, etiquetaEstado } from '../utils/estados-expediente';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fetchExpedientesTecnico } from '../services/expedientes.service';
import { getStoredUser, logout } from '../services/auth.service';
import {
  etiquetaMes,
  finalizarJornadaLaboral,
  obtenerResumenMensual,
  type ResumenMensualTecnico,
} from '../services/jornada.service';
import type { Expediente, Usuario } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Props = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'TecnicoHome'>;
};

const PRIORIDAD_URGENTE = new Set(['ALTA', 'URGENTE']);

type FiltroLista = 'activos' | 'terminados';

export default function TecnicoHomeScreen({ navigation }: Props) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [expedientes, setExpedientes] = useState<Expediente[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [filtroLista, setFiltroLista] = useState<FiltroLista>('activos');
  const [resumenMes, setResumenMes] = useState<ResumenMensualTecnico | null>(null);
  const [cerrandoJornada, setCerrandoJornada] = useState(false);

  const expedientesFiltrados = useMemo(
    () =>
      expedientes.filter((e) =>
        filtroLista === 'activos' ? esExpedienteActivo(e.estado) : !esExpedienteActivo(e.estado)
      ),
    [expedientes, filtroLista]
  );

  const statsJornada = useMemo(() => {
    const pendientes = expedientes.filter((e) => esExpedienteActivo(e.estado)).length;
    const terminados = expedientes.filter((e) => !esExpedienteActivo(e.estado)).length;
    return { pendientes, terminados };
  }, [expedientes]);

  const cargar = useCallback(async (user: Usuario) => {
    setError('');
    const [expResult, resumenResult] = await Promise.allSettled([
      fetchExpedientesTecnico(user),
      obtenerResumenMensual(user.nombre),
    ]);

    if (expResult.status === 'fulfilled') {
      setExpedientes(expResult.value);
    } else {
      const msg = expResult.reason?.message ?? '';
      setExpedientes([]);
      setError(
        msg.includes('Network request failed')
          ? 'Sin conexión al backend de hurtos (puerto 4000).'
          : msg || 'Error al cargar asignaciones.'
      );
      return;
    }

    if (resumenResult.status === 'fulfilled') {
      setResumenMes(resumenResult.value);
    } else {
      setResumenMes(null);
      const msg = resumenResult.reason?.message ?? '';
      setError(msg || 'No se pudo cargar el resumen mensual.');
    }
  }, []);

  useEffect(() => {
    (async () => {
      const user = await getStoredUser();
      if (!user) {
        navigation.replace('Login');
        return;
      }
      setUsuario(user);
      await cargar(user);
      setLoading(false);
    })();
  }, [navigation, cargar]);

  useFocusEffect(
    useCallback(() => {
      if (usuario) cargar(usuario);
    }, [usuario, cargar])
  );

  const onRefresh = useCallback(async () => {
    if (!usuario) return;
    setRefreshing(true);
    await cargar(usuario);
    setRefreshing(false);
  }, [usuario, cargar]);

  const handleLogout = useCallback(async () => {
    await logout();
    navigation.replace('Login');
  }, [navigation]);

  const ejecutarCierreJornada = useCallback(async () => {
    if (!usuario) return;
    setCerrandoJornada(true);
    try {
      const { realizadasHoy, resumen } = await finalizarJornadaLaboral(
        usuario.nombre,
        usuario.nombre
      );
      await cargar(usuario);
      Alert.alert(
        'Jornada finalizada',
        realizadasHoy > 0
          ? `Hoy contabilizaste ${realizadasHoy} inspección(es). Este mes llevas ${resumen.inspeccionesRealizadas} realizadas.`
          : `Jornada cerrada. Este mes llevas ${resumen.inspeccionesRealizadas} inspección(es) realizadas.`
      );
    } catch {
      Alert.alert('Error', 'No se pudo cerrar la jornada.');
    } finally {
      setCerrandoJornada(false);
    }
  }, [usuario, cargar]);

  const handleFinalizarJornada = useCallback(() => {
    if (!usuario) return;

    const pend = statsJornada.pendientes;
    const term = statsJornada.terminados;

    if (pend > 0) {
      Alert.alert(
        'Inspecciones pendientes',
        `Aún tienes ${pend} expediente(s) sin cerrar. ¿Finalizar la jornada igualmente? Los expedientes visibles se archivarán en el servidor.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Finalizar', style: 'destructive', onPress: ejecutarCierreJornada },
        ]
      );
      return;
    }

    Alert.alert(
      'Finalizar jornada',
      term > 0
        ? `Se archivarán ${term} inspección(es) en el servidor. Las listas quedarán limpias hasta nuevas asignaciones.`
        : 'Las listas quedarán limpias en el servidor hasta nuevas asignaciones.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Finalizar jornada', onPress: ejecutarCierreJornada },
      ]
    );
  }, [usuario, statsJornada, ejecutarCierreJornada]);

  const puedeCerrarJornada =
    statsJornada.pendientes === 0 && expedientes.length > 0;

  useLayoutEffect(() => {
    navigation.setOptions({
      title: 'Técnico de Campo',
      headerStyle: { backgroundColor: '#1a1a2e' },
      headerTintColor: '#f5a623',
      headerRight: () => (
        <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Salir</Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation, handleLogout]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#f5a623" />
        <Text style={styles.loadingText}>Cargando asignaciones...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.hero}>
        <Text style={styles.brand}>LOS TRES ERP</Text>
        <Text style={styles.greeting}>Hola, {usuario?.nombre}</Text>
        <Text style={styles.roleBadge}>TÉCNICO DE CAMPO</Text>
      </View>

      <View style={styles.mesBanner}>
        <Text style={styles.mesBannerTitle}>
          Resumen {resumenMes ? etiquetaMes(resumenMes.mes) : 'del mes'}
        </Text>
        {resumenMes?.ultimoCierre ? (
          <Text style={styles.mesBannerSub}>
            Último cierre: {resumenMes.ultimoCierre.slice(0, 16).replace('T', ' ')}
          </Text>
        ) : null}
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{resumenMes?.asignados ?? 0}</Text>
          <Text style={styles.statLabel}>Asignados (mes)</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={[styles.statValue, styles.statUrgent]}>{resumenMes?.urgentes ?? 0}</Text>
          <Text style={styles.statLabel}>Urgentes (mes)</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={[styles.statValue, styles.statOk]}>{resumenMes?.inspeccionesRealizadas ?? 0}</Text>
          <Text style={styles.statLabel}>Realizadas (mes)</Text>
        </View>
      </View>

      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabBtn, filtroLista === 'activos' && styles.tabBtnActive]}
          onPress={() => setFiltroLista('activos')}
        >
          <Text style={[styles.tabText, filtroLista === 'activos' && styles.tabTextActive]}>
            Pendientes ({statsJornada.pendientes})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, filtroLista === 'terminados' && styles.tabBtnActive]}
          onPress={() => setFiltroLista('terminados')}
        >
          <Text style={[styles.tabText, filtroLista === 'terminados' && styles.tabTextActive]}>
            Terminados ({statsJornada.terminados})
          </Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.sectionTitle}>Mis inspecciones</Text>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <FlatList
        data={expedientesFiltrados}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#f5a623" />}
        renderItem={({ item }) => {
          const ubicacion = coordenadasClienteExpediente(item);
          const nombre = item.nombre_cliente ?? item.cuenta?.nombre_cliente ?? 'Sin nombre';
          const dir = item.direccion ?? item.cuenta?.direccion ?? 'Sin dirección';
          const sec = item.sector ?? item.cuenta?.sector;
          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => navigation.navigate('ExpedienteDetalle', { expediente: item })}
            >
              <View style={styles.cardHeader}>
                <Text style={styles.cardCode}>{item.codigo}</Text>
                <Text
                  style={[
                    styles.priorityPill,
                    PRIORIDAD_URGENTE.has(item.prioridad) && styles.priorityUrgent,
                  ]}
                >
                  {item.prioridad}
                </Text>
              </View>
              <Text style={styles.clientName}>{nombre}</Text>
              <Text style={styles.address}>
                {dir}{sec ? ` · ${sec}` : ''}
              </Text>
              <View style={styles.cardFooter}>
                <Text style={styles.status}>{etiquetaEstado(item.estado)}</Text>
                {ubicacion ? (
                  <TouchableOpacity
                    style={styles.mapsPill}
                    onPress={(ev) => {
                      ev.stopPropagation();
                      Linking.openURL(ubicacion.googleMapsUrl);
                    }}
                  >
                    <Text style={styles.mapsPillText}>📍 IR</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyText}>
              {filtroLista === 'activos'
                ? expedientes.length === 0
                  ? 'Jornada cerrada o sin asignaciones. Las nuevas aparecerán aquí.'
                  : 'No tienes inspecciones pendientes. ¡Buen trabajo!'
                : expedientes.length === 0
                  ? 'Sin inspecciones terminadas en jornada activa.'
                  : 'Aún no has terminado ningún expediente en esta jornada.'}
            </Text>
            {puedeCerrarJornada && expedientesFiltrados.length === 0 ? (
              <TouchableOpacity
                style={[styles.cierreJornadaBtn, cerrandoJornada && styles.cierreJornadaBtnDisabled]}
                onPress={handleFinalizarJornada}
                disabled={cerrandoJornada}
              >
                {cerrandoJornada ? (
                  <ActivityIndicator color="#1a1a2e" size="small" />
                ) : (
                  <Text style={styles.cierreJornadaText}>✓ FINALIZAR JORNADA LABORAL</Text>
                )}
              </TouchableOpacity>
            ) : null}
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f0f1a' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0f0f1a' },
  loadingText: { marginTop: 12, color: '#aaa' },
  hero: {
    backgroundColor: '#1a1a2e',
    padding: 20,
    paddingBottom: 16,
    borderBottomWidth: 2,
    borderBottomColor: '#f5a623',
  },
  brand: { color: '#f5a623', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  greeting: { color: '#fff', fontSize: 22, fontWeight: 'bold', marginTop: 4 },
  roleBadge: {
    alignSelf: 'flex-start',
    marginTop: 8,
    color: '#1a1a2e',
    backgroundColor: '#f5a623',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 4,
    fontSize: 11,
    fontWeight: '700',
  },
  mesBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    backgroundColor: '#1a1a2e',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2a2a40',
  },
  mesBannerTitle: { color: '#f5a623', fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  mesBannerSub: { color: '#666', fontSize: 10, marginTop: 4, fontFamily: 'monospace' },
  statsRow: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  emptyWrap: { paddingHorizontal: 24, alignItems: 'center', marginTop: 24 },
  cierreJornadaBtn: {
    marginTop: 20,
    alignSelf: 'stretch',
    backgroundColor: '#4ade80',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
  },
  cierreJornadaBtnDisabled: { opacity: 0.6 },
  cierreJornadaText: { color: '#0f1a12', fontWeight: '800', fontSize: 12, letterSpacing: 0.5 },
  statCard: {
    flex: 1,
    backgroundColor: '#1a1a2e',
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2a2a40',
  },
  statValue: { color: '#fff', fontSize: 22, fontWeight: 'bold' },
  statUrgent: { color: '#ff6b6b' },
  statOk: { color: '#4ade80' },
  statLabel: { color: '#888', fontSize: 11, marginTop: 4 },
  tabRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 12,
    gap: 8,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    backgroundColor: '#1a1a2e',
    borderWidth: 1,
    borderColor: '#2a2a40',
  },
  tabBtnActive: { borderColor: '#f5a623', backgroundColor: '#2a2210' },
  tabText: { color: '#888', fontSize: 12, fontWeight: '600' },
  tabTextActive: { color: '#f5a623' },
  sectionTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  errorText: { color: '#ff6b6b', paddingHorizontal: 16, marginBottom: 8, fontSize: 13 },
  card: {
    backgroundColor: '#1a1a2e',
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 14,
    borderRadius: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#f5a623',
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardCode: { color: '#f5a623', fontSize: 15, fontWeight: 'bold' },
  priorityPill: {
    color: '#aaa',
    fontSize: 11,
    backgroundColor: '#2a2a40',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  priorityUrgent: { color: '#ff6b6b', backgroundColor: '#3a2020' },
  clientName: { color: '#fff', fontSize: 15, marginTop: 8, fontWeight: '500' },
  address: { color: '#999', fontSize: 13, marginTop: 4 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  status: { color: '#6eb5ff', fontSize: 12, fontWeight: '500' },
  mapsPill: {
    backgroundColor: '#2a2210',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#f5a623',
  },
  mapsPillText: { color: '#f5a623', fontSize: 11, fontWeight: '700' },
  emptyText: { color: '#666', textAlign: 'center', lineHeight: 22 },
  logoutBtn: { marginRight: 8 },
  logoutText: { color: '#f5a623', fontWeight: '600' },
});

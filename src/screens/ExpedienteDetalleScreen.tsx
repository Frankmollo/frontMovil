import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
  Alert,
  ActivityIndicator,
  RefreshControl,
  TextInput,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { getDevHost } from '../config/host';
import { getStoredUser } from '../services/auth.service';
import {
  formatFechaDocumento,
  formatTamano,
  listarDocumentosExpediente,
  subirDocumentoDms,
} from '../services/dms.service';
import {
  fetchExpediente,
  guardarUbicacionTecnico,
  marcarEnProceso,
  marcarRealizado,
  marcarTerminado,
} from '../services/expedientes.service';
import { coordenadasClienteExpediente } from '../utils/ubicacion-expediente';
import { buscarClientePorCuenta, type ClienteEmpresarial } from '../services/clientes.service';
import { mapsUrlDesdeCoords, obtenerUbicacionMovil } from '../services/ubicacion.service';
import { etiquetaEstado } from '../utils/estados-expediente';
import type { ArchivoMovil, DocumentoDms } from '../types/dms';

type Props = NativeStackScreenProps<RootStackParamList, 'ExpedienteDetalle'>;

function InfoRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value || '—'}</Text>
    </View>
  );
}

async function abrirEnMaps(url: string) {
  const puede = await Linking.canOpenURL(url);
  if (!puede) {
    Alert.alert('Error', 'No se pudo abrir Google Maps en este dispositivo.');
    return;
  }
  await Linking.openURL(url);
}

function nombreDesdeUri(uri: string, fallback: string): string {
  const parte = uri.split('/').pop();
  return parte && parte.includes('.') ? parte : fallback;
}

const ESTADOS_FINALES = new Set(['CERRADO', 'CONFIRMADO', 'DESESTIMADO']);

export default function ExpedienteDetalleScreen({ route, navigation }: Props) {
  const expedienteInicial = route.params.expediente;
  const [exp, setExp] = useState(expedienteInicial);

  const [documentos, setDocumentos] = useState<DocumentoDms[]>([]);
  const [cargandoDocs, setCargandoDocs] = useState(true);
  const [subiendo, setSubiendo] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorDocs, setErrorDocs] = useState('');
  const [notasInspeccion, setNotasInspeccion] = useState(exp.observaciones ?? '');
  const [guardandoEstado, setGuardandoEstado] = useState(false);
  const [guardandoUbicacion, setGuardandoUbicacion] = useState(false);
  const [clienteEmpresarial, setClienteEmpresarial] = useState<ClienteEmpresarial | null>(null);
  const [cargandoCliente, setCargandoCliente] = useState(false);
  const [cargandoExpediente, setCargandoExpediente] = useState(true);

  const inspeccionCerrada = ESTADOS_FINALES.has(exp.estado);

  const nombreCliente = clienteEmpresarial?.nombre ?? exp.nombre_cliente ?? exp.cuenta?.nombre_cliente;
  const sectorCaso = exp.sector ?? exp.cuenta?.sector ?? clienteEmpresarial?.direccion;
  const direccionCliente = exp.direccion ?? exp.cuenta?.direccion ?? clienteEmpresarial?.direccion;
  const ubicacion = useMemo(() => coordenadasClienteExpediente(exp), [exp]);
  const medidorEmpresarial = useMemo(() => {
    if (!clienteEmpresarial?.medidores?.length || !exp.numero_cuenta) return null;
    const cuenta = exp.numero_cuenta.trim();
    return (
      clienteEmpresarial.medidores.find(
        (m) =>
          m.codigo === cuenta ||
          m.codigo === `MED-${cuenta}` ||
          m.codigo.replace(/^MED-/i, '') === cuenta
      ) ?? clienteEmpresarial.medidores[0]
    );
  }, [clienteEmpresarial, exp.numero_cuenta]);

  const linkDms = useMemo(
    () => ({
      meterId: exp.numero_cuenta ?? null,
      tecnicoAsignado: exp.tecnico_asignado ?? null,
    }),
    [exp.numero_cuenta, exp.tecnico_asignado]
  );

  const cargarDocumentos = useCallback(async () => {
    try {
      setErrorDocs('');
      const user = await getStoredUser();
      if (!user) return;
      const lista = await listarDocumentosExpediente(user.id, linkDms);
      setDocumentos(lista);
    } catch (err) {
      const msg = (err as Error).message || '';
      setErrorDocs(
        msg.includes('Network request failed') || msg.includes('Failed to fetch')
          ? 'Sin conexión al DMS (puerto 8081). Verifique Docker y la IP en .env.'
          : msg || 'No se pudieron cargar los documentos.'
      );
      setDocumentos([]);
    } finally {
      setCargandoDocs(false);
      setRefreshing(false);
    }
  }, [linkDms]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: exp.codigo,
      headerStyle: { backgroundColor: '#1a1a2e' },
      headerTintColor: '#f5a623',
    });
  }, [navigation, exp.codigo]);

  const capturarGps = useCallback(async () => {
    try {
      return await obtenerUbicacionMovil();
    } catch (err) {
      Alert.alert('Ubicación', (err as Error).message || 'No se pudo obtener el GPS.');
      return null;
    }
  }, []);

  const registrarUbicacion = useCallback(async () => {
    const user = await getStoredUser();
    if (!user) {
      Alert.alert('Sesión', 'Debe iniciar sesión nuevamente.');
      return;
    }
    setGuardandoUbicacion(true);
    try {
      const gps = await capturarGps();
      if (!gps) return;
      const actualizado = await guardarUbicacionTecnico(exp.id, user.nombre, gps);
      setExp((prev) => ({ ...prev, ...actualizado }));
      Alert.alert('Ubicación guardada', `GPS registrado: ${gps.lat}, ${gps.lng}`);
    } catch (err) {
      Alert.alert('Error', (err as Error).message || 'No se pudo guardar la ubicación.');
    } finally {
      setGuardandoUbicacion(false);
    }
  }, [capturarGps, exp.id]);

  const aplicarEstado = useCallback(
    async (accion: 'proceso' | 'realizado' | 'terminado') => {
      const user = await getStoredUser();
      if (!user) {
        Alert.alert('Sesión', 'Debe iniciar sesión nuevamente.');
        return;
      }

      const ejecutar = async () => {
        setGuardandoEstado(true);
        try {
          const notas = notasInspeccion.trim() || undefined;
          const gps = await capturarGps();
          let actualizado;
          if (accion === 'proceso') {
            actualizado = await marcarEnProceso(exp.id, user.nombre, notas, gps ?? undefined);
          } else if (accion === 'realizado') {
            actualizado = await marcarRealizado(exp.id, user.nombre, notas, gps ?? undefined);
          } else {
            actualizado = await marcarTerminado(exp.id, user.nombre, notas, gps ?? undefined);
          }
          setExp((prev) => ({ ...prev, ...actualizado }));
          const msg =
            accion === 'proceso'
              ? 'Expediente marcado como En proceso.'
              : accion === 'realizado'
                ? 'Inspección registrada como Realizada.'
                : 'Expediente Terminado y cerrado.';
          Alert.alert('Estado actualizado', msg, [
            { text: 'OK' },
            ...(accion === 'terminado'
              ? [{ text: 'Volver a lista', onPress: () => navigation.goBack() }]
              : []),
          ]);
        } catch (err) {
          Alert.alert('Error', (err as Error).message || 'No se pudo actualizar el estado.');
        } finally {
          setGuardandoEstado(false);
        }
      };

      if (accion === 'terminado') {
        Alert.alert(
          'Terminar inspección',
          '¿Confirmas que la inspección de campo está completa? El expediente saldrá de tu lista de pendientes.',
          [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Terminar', style: 'destructive', onPress: ejecutar },
          ]
        );
        return;
      }
      await ejecutar();
    },
    [exp.id, notasInspeccion, navigation, capturarGps]
  );

  const cargarClienteEmpresarial = useCallback(async () => {
    if (!exp.numero_cuenta?.trim()) {
      setClienteEmpresarial(null);
      return;
    }
    setCargandoCliente(true);
    try {
      const cliente = await buscarClientePorCuenta(exp.numero_cuenta);
      setClienteEmpresarial(cliente);
    } catch {
      setClienteEmpresarial(null);
    } finally {
      setCargandoCliente(false);
    }
  }, [exp.numero_cuenta]);

  const recargarExpediente = useCallback(async () => {
    try {
      const actualizado = await fetchExpediente(exp.id);
      if (actualizado) setExp(actualizado);
    } catch {
      /* mantiene datos de navegación */
    } finally {
      setCargandoExpediente(false);
    }
  }, [exp.id]);

  React.useEffect(() => {
    recargarExpediente();
  }, [recargarExpediente]);

  React.useEffect(() => {
    cargarDocumentos();
  }, [cargarDocumentos]);

  React.useEffect(() => {
    cargarClienteEmpresarial();
  }, [cargarClienteEmpresarial]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    recargarExpediente().finally(() => setRefreshing(false));
    cargarDocumentos();
  }, [cargarDocumentos, recargarExpediente]);

  const procesarSubida = useCallback(
    async (archivo: ArchivoMovil) => {
      const user = await getStoredUser();
      if (!user) {
        Alert.alert('Sesión', 'Debe iniciar sesión nuevamente.');
        return;
      }
      setSubiendo(true);
      try {
        await subirDocumentoDms(user.id, archivo, linkDms);
        Alert.alert('Listo', `«${archivo.name}» subido al expediente.`);
        await cargarDocumentos();
      } catch (err) {
        Alert.alert('Error al subir', (err as Error).message || 'Intente de nuevo.');
      } finally {
        setSubiendo(false);
      }
    },
    [linkDms, cargarDocumentos]
  );

  const tomarFoto = useCallback(async () => {
    const ImagePicker = await import('expo-image-picker');
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permiso', 'Se necesita acceso a la cámara para tomar fotos.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.[0]) return;

    const asset = result.assets[0];
    const name = asset.fileName ?? `foto_${Date.now()}.jpg`;
    await procesarSubida({
      uri: asset.uri,
      name,
      mimeType: asset.mimeType ?? 'image/jpeg',
      size: asset.fileSize ?? 0,
    });
  }, [procesarSubida]);

  const elegirArchivo = useCallback(async () => {
    const DocumentPicker = await import('expo-document-picker');
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
      type: ['image/*', 'application/pdf'],
    });
    if (result.canceled || !result.assets?.[0]) return;

    const asset = result.assets[0];
    await procesarSubida({
      uri: asset.uri,
      name: asset.name,
      mimeType: asset.mimeType ?? 'application/octet-stream',
      size: asset.size ?? 0,
    });
  }, [procesarSubida]);

  const elegirGaleria = useCallback(async () => {
    const ImagePicker = await import('expo-image-picker');
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permiso', 'Se necesita acceso a la galería.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.[0]) return;

    const asset = result.assets[0];
    await procesarSubida({
      uri: asset.uri,
      name: asset.fileName ?? nombreDesdeUri(asset.uri, `imagen_${Date.now()}.jpg`),
      mimeType: asset.mimeType ?? 'image/jpeg',
      size: asset.fileSize ?? 0,
    });
  }, [procesarSubida]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#f5a623" />
      }
    >
      <View style={styles.badgeRow}>
        <Text style={styles.badgeEstado}>{etiquetaEstado(exp.estado)}</Text>
        <Text style={styles.badgePrioridad}>{exp.prioridad}</Text>
      </View>

      <Text style={styles.section}>Cierre de inspección</Text>
      <View style={styles.panel}>
        <Text style={styles.docHint}>
          Marca el avance de tu visita. «Terminado» cierra el caso y lo quita de pendientes.
        </Text>
        <Text style={styles.label}>Notas de inspección</Text>
        <TextInput
          style={styles.notasInput}
          value={notasInspeccion}
          onChangeText={setNotasInspeccion}
          placeholder="Hallazgos, medidor, observaciones de campo..."
          placeholderTextColor="#555"
          multiline
          editable={!inspeccionCerrada && !guardandoEstado}
        />
        <View style={styles.estadoRow}>
          <TouchableOpacity
            style={[
              styles.estadoBtn,
              styles.estadoProceso,
              (inspeccionCerrada || guardandoEstado) && styles.estadoBtnDisabled,
              exp.estado === 'EN_INVESTIGACION' && styles.estadoBtnActive,
            ]}
            onPress={() => aplicarEstado('proceso')}
            disabled={inspeccionCerrada || guardandoEstado}
          >
            <Text style={styles.estadoBtnText}>EN PROCESO</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.estadoBtn,
              styles.estadoRealizado,
              (inspeccionCerrada || guardandoEstado) && styles.estadoBtnDisabled,
              exp.estado === 'INSPECCION_REALIZADA' && styles.estadoBtnActive,
            ]}
            onPress={() => aplicarEstado('realizado')}
            disabled={inspeccionCerrada || guardandoEstado}
          >
            <Text style={styles.estadoBtnText}>REALIZADO</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.estadoBtn,
              styles.estadoTerminado,
              (inspeccionCerrada || guardandoEstado) && styles.estadoBtnDisabled,
              exp.estado === 'CERRADO' && styles.estadoBtnActive,
            ]}
            onPress={() => aplicarEstado('terminado')}
            disabled={inspeccionCerrada || guardandoEstado}
          >
            <Text style={styles.estadoBtnText}>TERMINADO</Text>
          </TouchableOpacity>
        </View>
        {guardandoEstado ? (
          <View style={styles.uploadingRow}>
            <ActivityIndicator color="#f5a623" size="small" />
            <Text style={styles.uploadingText}>Guardando estado...</Text>
          </View>
        ) : null}
        {inspeccionCerrada ? (
          <Text style={styles.estadoFinalMsg}>Este expediente ya está cerrado en tu lista.</Text>
        ) : null}
      </View>

      <Text style={styles.section}>Documentos (DMS)</Text>
      <View style={styles.panel}>
        <Text style={styles.docHint}>
          Vinculados a cuenta <Text style={styles.mono}>{exp.numero_cuenta || '—'}</Text>
          {exp.tecnico_asignado ? ` · técnico ${exp.tecnico_asignado}` : ''}
          {'\n'}API: <Text style={styles.mono}>{getDevHost()}:4000</Text> (proxy DMS/S3)
        </Text>

        <View style={styles.uploadRow}>
          <TouchableOpacity
            style={[styles.uploadBtn, subiendo && styles.uploadBtnDisabled]}
            onPress={tomarFoto}
            disabled={subiendo}
          >
            <Text style={styles.uploadBtnText}>📷 CÁMARA</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.uploadBtn, subiendo && styles.uploadBtnDisabled]}
            onPress={elegirGaleria}
            disabled={subiendo}
          >
            <Text style={styles.uploadBtnText}>🖼 GALERÍA</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.uploadBtn, subiendo && styles.uploadBtnDisabled]}
            onPress={elegirArchivo}
            disabled={subiendo}
          >
            <Text style={styles.uploadBtnText}>📄 ARCHIVO</Text>
          </TouchableOpacity>
        </View>

        {subiendo ? (
          <View style={styles.uploadingRow}>
            <ActivityIndicator color="#f5a623" size="small" />
            <Text style={styles.uploadingText}>Subiendo al ms-documental-dms…</Text>
          </View>
        ) : null}

        {errorDocs ? <Text style={styles.errorDocs}>{errorDocs}</Text> : null}

        {cargandoDocs ? (
          <ActivityIndicator color="#f5a623" style={{ marginTop: 12 }} />
        ) : documentos.length === 0 && !errorDocs ? (
          <Text style={styles.emptyDocs}>Sin documentos aún para este expediente.</Text>
        ) : (
          documentos.map((doc) => (
            <View key={doc.id} style={styles.docItem}>
              <Text style={styles.docName}>{doc.fileName}</Text>
              <Text style={styles.docMeta}>
                {formatTamano(doc.sizeBytes)} · {formatFechaDocumento(doc.uploadedAt)}
              </Text>
            </View>
          ))
        )}
      </View>

      <Text style={styles.section}>Mi ubicación (GPS móvil)</Text>
      <View style={styles.panel}>
        <Text style={styles.docHint}>
          Registra dónde estás en campo. Se guarda automáticamente al cambiar el estado de la
          inspección.
        </Text>
        {exp.ubicacion_tecnico_lat != null && exp.ubicacion_tecnico_lng != null ? (
          <>
            <InfoRow
              label="Coordenadas GPS"
              value={`${exp.ubicacion_tecnico_lat}, ${exp.ubicacion_tecnico_lng}`}
            />
            <InfoRow
              label="Registrado"
              value={exp.ubicacion_tecnico_fecha?.slice(0, 19).replace('T', ' ') ?? '—'}
            />
            <TouchableOpacity
              style={styles.mapsBtn}
              onPress={() =>
                abrirEnMaps(
                  exp.ubicacion_tecnico_maps_url ??
                    mapsUrlDesdeCoords(exp.ubicacion_tecnico_lat!, exp.ubicacion_tecnico_lng!)
                )
              }
            >
              <Text style={styles.mapsBtnText}>VER MI UBICACIÓN EN MAPS</Text>
            </TouchableOpacity>
          </>
        ) : (
          <Text style={styles.noUbicacion}>Aún no se registró la ubicación del móvil.</Text>
        )}
        {!inspeccionCerrada ? (
          <TouchableOpacity
            style={[styles.mapsBtn, styles.gpsBtn, (guardandoUbicacion || guardandoEstado) && styles.estadoBtnDisabled]}
            onPress={registrarUbicacion}
            disabled={guardandoUbicacion || guardandoEstado}
          >
            {guardandoUbicacion ? (
              <ActivityIndicator color="#1a1a2e" size="small" />
            ) : (
              <Text style={styles.gpsBtnText}>📍 REGISTRAR UBICACIÓN ACTUAL</Text>
            )}
          </TouchableOpacity>
        ) : null}
      </View>

      <Text style={styles.section}>Ubicación del cliente (BD)</Text>
      <View style={styles.panel}>
        {cargandoExpediente ? (
          <ActivityIndicator color="#f5a623" />
        ) : ubicacion ? (
          <>
            {ubicacion.codigo ? (
              <InfoRow label="Código catastral" value={ubicacion.codigo} />
            ) : null}
            <InfoRow label="Coordenadas GPS" value={`${ubicacion.lat}, ${ubicacion.lng}`} />
            <TouchableOpacity
              style={styles.mapsBtn}
              onPress={() => abrirEnMaps(ubicacion.googleMapsUrl)}
            >
              <Text style={styles.mapsBtnText}>IR AL PUNTO DEL CLIENTE</Text>
            </TouchableOpacity>
          </>
        ) : (
          <Text style={styles.noUbicacion}>
            Sin coordenadas registradas en el expediente o cuenta vinculada.
            {exp.sector ? `\nSector: ${exp.sector}` : ''}
          </Text>
        )}
      </View>

      <Text style={styles.section}>Datos del caso</Text>
      <View style={styles.panel}>
        {cargandoCliente ? (
          <View style={styles.uploadingRow}>
            <ActivityIndicator color="#f5a623" size="small" />
            <Text style={styles.uploadingText}>Consultando cliente en gestión empresarial...</Text>
          </View>
        ) : null}
        <InfoRow
          label="Cliente"
          value={
            nombreCliente ??
            (cargandoCliente
              ? 'Buscando...'
              : exp.numero_cuenta
                ? `Sin registro para ${exp.numero_cuenta}`
                : '—')
          }
        />
        {clienteEmpresarial?.cedula ? (
          <InfoRow label="Cédula / NIT" value={clienteEmpresarial.cedula} />
        ) : null}
        <InfoRow label="N° cuenta / medidor" value={exp.numero_cuenta} />
        {medidorEmpresarial ? (
          <InfoRow
            label="Medidor"
            value={`${medidorEmpresarial.codigo}${medidorEmpresarial.estado ? ` · ${medidorEmpresarial.estado}` : ''}`}
          />
        ) : null}
        <InfoRow label="Dirección" value={direccionCliente} />
        <InfoRow label="Sector / catastral" value={sectorCaso} />
        <InfoRow label="Técnico asignado" value={exp.tecnico_asignado} />
        <InfoRow label="Fecha apertura" value={exp.fecha_apertura?.slice(0, 10)} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f0f1a' },
  content: { padding: 16, paddingBottom: 32 },
  badgeRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  badgeEstado: {
    color: '#6eb5ff',
    backgroundColor: '#1a2a40',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    fontWeight: '600',
    fontSize: 13,
  },
  badgePrioridad: {
    color: '#f5a623',
    backgroundColor: '#2a2210',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    fontWeight: '600',
    fontSize: 13,
  },
  section: { color: '#f5a623', fontSize: 13, fontWeight: '700', marginBottom: 8, letterSpacing: 0.5 },
  panel: {
    backgroundColor: '#1a1a2e',
    borderRadius: 10,
    padding: 14,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#2a2a40',
  },
  row: { marginBottom: 12 },
  label: { color: '#888', fontSize: 12, marginBottom: 2 },
  value: { color: '#fff', fontSize: 15 },
  mono: { fontFamily: 'monospace', color: '#f5a623' },
  docHint: { color: '#888', fontSize: 12, marginBottom: 12, lineHeight: 18 },
  uploadRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  uploadBtn: {
    flex: 1,
    backgroundColor: '#2a2210',
    borderWidth: 1,
    borderColor: '#f5a623',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  uploadBtnDisabled: { opacity: 0.5 },
  uploadBtnText: { color: '#f5a623', fontSize: 10, fontWeight: '700' },
  uploadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  uploadingText: { color: '#aaa', fontSize: 12 },
  errorDocs: { color: '#ff6b6b', fontSize: 12, marginTop: 8, lineHeight: 18 },
  emptyDocs: { color: '#666', fontSize: 13, marginTop: 8, fontStyle: 'italic' },
  docItem: {
    borderTopWidth: 1,
    borderTopColor: '#2a2a40',
    paddingTop: 10,
    marginTop: 10,
  },
  docName: { color: '#fff', fontSize: 14, fontWeight: '500' },
  docMeta: { color: '#888', fontSize: 11, marginTop: 2 },
  mapsBtn: {
    backgroundColor: '#f5a623',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  mapsBtnText: { color: '#1a1a2e', fontWeight: '800', fontSize: 13 },
  gpsBtn: { backgroundColor: '#2a4a6a', marginTop: 12 },
  gpsBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  noUbicacion: { color: '#888', fontSize: 13, lineHeight: 20 },
  obsText: { color: '#ccc', fontSize: 14, lineHeight: 22 },
  notasInput: {
    backgroundColor: '#0f0f1a',
    borderWidth: 1,
    borderColor: '#2a2a40',
    borderRadius: 8,
    color: '#fff',
    padding: 12,
    minHeight: 72,
    textAlignVertical: 'top',
    marginBottom: 12,
    fontSize: 14,
  },
  estadoRow: { flexDirection: 'row', gap: 8 },
  estadoBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
  },
  estadoBtnDisabled: { opacity: 0.4 },
  estadoBtnActive: { borderWidth: 2, borderColor: '#fff' },
  estadoProceso: { backgroundColor: '#1a3a5c', borderColor: '#6eb5ff' },
  estadoRealizado: { backgroundColor: '#1a3a2a', borderColor: '#4ade80' },
  estadoTerminado: { backgroundColor: '#3a2a1a', borderColor: '#f5a623' },
  estadoBtnText: { color: '#fff', fontSize: 9, fontWeight: '800', letterSpacing: 0.3 },
  estadoFinalMsg: { color: '#4ade80', fontSize: 12, marginTop: 10, fontStyle: 'italic' },
});

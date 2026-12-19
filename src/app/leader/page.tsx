'use client';

import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native-web';
import { useAeroRouter } from '@/navigation';
import { SafeAreaView } from '@/components/SafeAreaView';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { aeroApi } from '@/services/api';
import { AeroCard, AppHeader, OrangeButton, SecondaryButton, StatCard, StatusBadge } from '@/components/aeropack/UiKit';

type LeaderTab = 'CONTROLS' | 'RIDE_ROUTE' | 'RIDERS_SOS' | 'COMMS';

export default function LeaderControlPanelScreen() {
  const router = useAeroRouter();
  const { token, user, activeRide, peloton, sosIncidents, wsConnected, isOfflineFallback, selectRide, refreshRideData } =
    useAeroPack();

  const [tab, setTab] = useState<LeaderTab>('CONTROLS');
  const [msg, setMsg] = useState<string | null>(null);

  // Create/Edit Ride
  const [rideTitle, setRideTitle] = useState(activeRide?.title ?? '');
  const [rideStart, setRideStart] = useState(activeRide?.start_location_name ?? 'Pune');
  const [rideDest, setRideDest] = useState(activeRide?.destination_name ?? 'Mumbai');
  const [rideDist, setRideDist] = useState(String(activeRide?.distance_km ?? 160));
  const [gpxXml, setGpxXml] = useState('');

  // Checkpoints / Hazards / Announcements
  const [cpName, setCpName] = useState('');
  const [cpKm, setCpKm] = useState('90');
  const [hazTitle, setHazTitle] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');

  const isLeader = user?.role === 'LEADER' || user?.role === 'ADMIN';

  const runAction = async (fn: () => Promise<string>) => {
    setMsg(null);
    try {
      const ok = await fn();
      await refreshRideData();
      setMsg(ok);
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  if (!isLeader) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.container}>
          <AppHeader title="LEADER PANEL" subtitle="Restricted" onBack={() => router.back()} />
          <AeroCard>
            <Text style={styles.sectionTitle}>Leader Role Required</Text>
            <Text style={styles.muted}>Ordinary Ride Members cannot access Leader Control operations.</Text>
          </AeroCard>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.container}>
        <AppHeader
          title="LEADER CONTROL"
          subtitle={activeRide ? `#${activeRide.ride_code} · ${activeRide.status}` : 'Command'}
          connected={!isOfflineFallback && wsConnected}
          onBack={() => router.back()}
        />

        {/* Compact Segmented Sub-Tabs */}
        <View style={styles.segRow}>
          {(
            [
              { id: 'CONTROLS', label: 'Ops' },
              { id: 'RIDE_ROUTE', label: 'Ride/GPX' },
              { id: 'RIDERS_SOS', label: 'Riders/SOS' },
              { id: 'COMMS', label: 'Comms' },
            ] as const
          ).map((t) => (
            <Pressable key={t.id} onPress={() => setTab(t.id)} style={[styles.segBtn, tab === t.id && styles.segBtnActive]}>
              <Text style={[styles.segText, tab === t.id && styles.segTextActive]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        {msg ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText} numberOfLines={2}>{msg}</Text>
          </View>
        ) : null}

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 10, paddingBottom: 16 }}>
          {tab === 'CONTROLS' ? (
            <>
              <View style={styles.statsRow}>
                <StatCard label="Active" value={peloton?.activeRiders ?? 0} accent={AeroColors.success} />
                <StatCard label="Behind" value={peloton?.fallingBehindRiders ?? 0} accent={AeroColors.orange} />
                <StatCard label="SOS" value={peloton?.activeSosCount ?? 0} accent={AeroColors.danger} />
              </View>
              <AeroCard>
                <Text style={styles.sectionTitle}>Ride Lifecycle & Code</Text>
                <Text style={styles.muted}>Invitation Code: #{activeRide?.ride_code ?? '--'} · Spread {(Math.round((peloton?.fragmentationSpreadM ?? 0) / 100) / 10).toFixed(1)} km</Text>
                <View style={styles.rowGap}>
                  <View style={{ flex: 1 }}>
                    <OrangeButton
                      title="Start Ride"
                      compact
                      onPress={() => runAction(async () => {
                        await aeroApi.updateRideStatus(token!, activeRide!.id, 'ACTIVE');
                        return 'Ride started';
                      })}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <SecondaryButton
                      title="Pause"
                      compact
                      onPress={() => runAction(async () => {
                        await aeroApi.updateRideStatus(token!, activeRide!.id, 'PAUSED');
                        return 'Ride paused';
                      })}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <SecondaryButton
                      title="End Ride"
                      danger
                      compact
                      onPress={() => runAction(async () => {
                        await aeroApi.updateRideStatus(token!, activeRide!.id, 'ENDED');
                        return 'Ride ended & location sharing stopped';
                      })}
                    />
                  </View>
                </View>
              </AeroCard>
            </>
          ) : null}

          {tab === 'RIDE_ROUTE' ? (
            <>
              <AeroCard>
                <Text style={styles.sectionTitle}>Create or Edit Ride Info</Text>
                <TextInput value={rideTitle} onChangeText={setRideTitle} placeholder="Ride Title" placeholderTextColor={AeroColors.textMuted} style={styles.input} />
                <View style={styles.rowGap}>
                  <TextInput value={rideStart} onChangeText={setRideStart} placeholder="Start" placeholderTextColor={AeroColors.textMuted} style={[styles.input, { flex: 1 }]} />
                  <TextInput value={rideDest} onChangeText={setRideDest} placeholder="Destination" placeholderTextColor={AeroColors.textMuted} style={[styles.input, { flex: 1 }]} />
                </View>
                <TextInput value={rideDist} onChangeText={setRideDist} keyboardType="numeric" placeholder="Distance km" placeholderTextColor={AeroColors.textMuted} style={styles.input} />
                <View style={styles.rowGap}>
                  <View style={{ flex: 1 }}>
                    <SecondaryButton
                      title="Save Edits"
                      compact
                      onPress={() => runAction(async () => {
                        await aeroApi.updateRide(token!, activeRide!.id, {
                          title: rideTitle,
                          startLocationName: rideStart,
                          destinationName: rideDest,
                          distanceKm: Number(rideDist) || 100,
                        });
                        return 'Ride details updated';
                      })}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <OrangeButton
                      title="Create New Ride"
                      compact
                      onPress={() => runAction(async () => {
                        const created = await aeroApi.createRide(token!, {
                          title: rideTitle || 'New Group Ride',
                          startLocationName: rideStart || 'Pune',
                          destinationName: rideDest || 'Lonavala',
                          distanceKm: Number(rideDist) || 70,
                          expectedDurationMin: 180,
                        });
                        await selectRide(created.ride.id);
                        return `Created ride #${created.ride.ride_code}`;
                      })}
                    />
                  </View>
                </View>
              </AeroCard>

              <AeroCard>
                <Text style={styles.sectionTitle}>Import GPX Route</Text>
                <TextInput
                  value={gpxXml}
                  onChangeText={setGpxXml}
                  placeholder="Paste <gpx> XML track points..."
                  placeholderTextColor={AeroColors.textMuted}
                  multiline
                  style={[styles.input, { minHeight: 70 }]}
                />
                <OrangeButton
                  title="Upload & Publish GPX"
                  compact
                  onPress={() => runAction(async () => {
                    const res = await aeroApi.uploadRoute(token!, activeRide!.id, { gpxXml });
                    setGpxXml('');
                    return `Published route v${res.versionNumber} (${res.totalDistanceKm} km)`;
                  })}
                />
              </AeroCard>
            </>
          ) : null}

          {tab === 'RIDERS_SOS' ? (
            <>
              <AeroCard>
                <Text style={styles.sectionTitle}>Emergency SOS Requests ({sosIncidents.length})</Text>
                {sosIncidents.length === 0 ? (
                  <Text style={styles.muted}>No SOS requests in this ride.</Text>
                ) : (
                  sosIncidents.slice(0, 4).map((s) => (
                    <View key={s.id} style={styles.itemRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemTitle}>{s.rider_name || s.rider_id}</Text>
                        <Text style={styles.muted}>{s.status} · {s.responder_name || 'Unassigned'}</Text>
                      </View>
                      {s.status !== 'RESOLVED' ? (
                        <Pressable
                          onPress={() => runAction(async () => {
                            await aeroApi.respondSos(token!, activeRide!.id, s.id, { action: 'RESOLVED' });
                            return 'SOS marked Resolved';
                          })}
                          style={styles.miniAction}
                        >
                          <Text style={styles.miniActionText}>Resolve</Text>
                        </Pressable>
                      ) : (
                        <StatusBadge label="RESOLVED" tone="green" />
                      )}
                    </View>
                  ))
                )}
              </AeroCard>

              <AeroCard>
                <Text style={styles.sectionTitle}>Riders, Battery & Connectivity ({peloton?.riders.length ?? 0})</Text>
                {(peloton?.riders ?? []).map((r) => (
                  <Pressable
                    key={r.userId}
                    onPress={() => router.push({ pathname: '/rider-detail', params: { userId: r.userId } })}
                    style={styles.itemRow}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{r.fullName}</Text>
                      <Text style={styles.muted}>
                        Battery {r.batteryPct ?? '--'}% · {r.connectivity} · {r.freshness}
                      </Text>
                    </View>
                    <StatusBadge
                      label={r.pelotonStatus}
                      tone={r.pelotonStatus === 'SOS' ? 'red' : r.pelotonStatus === 'FALLING_BEHIND' ? 'orange' : 'green'}
                    />
                  </Pressable>
                ))}
              </AeroCard>
            </>
          ) : null}

          {tab === 'COMMS' ? (
            <>
              <AeroCard>
                <Text style={styles.sectionTitle}>Send Peloton Announcement</Text>
                <TextInput value={annTitle} onChangeText={setAnnTitle} placeholder="Title" placeholderTextColor={AeroColors.textMuted} style={styles.input} />
                <TextInput value={annBody} onChangeText={setAnnBody} placeholder="Message" placeholderTextColor={AeroColors.textMuted} style={styles.input} />
                <OrangeButton
                  title="Broadcast Announcement"
                  compact
                  onPress={() => runAction(async () => {
                    await aeroApi.createAnnouncement(token!, activeRide!.id, {
                      category: 'REGROUP',
                      priority: 3,
                      title: annTitle,
                      message: annBody,
                      voiceEnabled: true,
                    });
                    setAnnTitle('');
                    setAnnBody('');
                    return 'Announcement broadcast';
                  })}
                />
              </AeroCard>

              <AeroCard>
                <Text style={styles.sectionTitle}>Add Road Hazard or Checkpoint</Text>
                <TextInput value={hazTitle} onChangeText={setHazTitle} placeholder="Hazard title (e.g. Gravel turn)" placeholderTextColor={AeroColors.textMuted} style={styles.input} />
                <SecondaryButton
                  title="Publish Road Hazard"
                  compact
                  onPress={() => runAction(async () => {
                    await aeroApi.createMarker(token!, activeRide!.id, {
                      category: 'ROAD_DAMAGE',
                      severity: 'CAUTION',
                      title: hazTitle,
                      lat: peloton?.leaderLocation?.lat ?? 18.7546,
                      lng: peloton?.leaderLocation?.lng ?? 73.4062,
                    });
                    setHazTitle('');
                    return 'Hazard marker published';
                  })}
                />
                <View style={styles.rowGap}>
                  <TextInput value={cpName} onChangeText={setCpName} placeholder="Checkpoint / Break name" placeholderTextColor={AeroColors.textMuted} style={[styles.input, { flex: 2 }]} />
                  <TextInput value={cpKm} onChangeText={setCpKm} keyboardType="numeric" placeholder="km" placeholderTextColor={AeroColors.textMuted} style={[styles.input, { flex: 0.7 }]} />
                </View>
                <OrangeButton
                  title="Add Checkpoint"
                  compact
                  onPress={() => runAction(async () => {
                    await aeroApi.createCheckpoint(token!, activeRide!.id, {
                      name: cpName,
                      checkpointType: 'CHECKPOINT',
                      lat: peloton?.leaderLocation?.lat ?? 18.7546,
                      lng: peloton?.leaderLocation?.lng ?? 73.4062,
                      distanceFromStartKm: Number(cpKm) || 0,
                    });
                    setCpName('');
                    return 'Checkpoint added';
                  })}
                />
              </AeroCard>
            </>
          ) : null}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AeroColors.background },
  container: { flex: 1, paddingHorizontal: 14, paddingTop: 6, gap: 10 },
  segRow: { flexDirection: 'row', gap: 6 },
  segBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: AeroRadius.sm,
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: { backgroundColor: AeroColors.orange, borderColor: AeroColors.orange },
  segText: { color: AeroColors.textSecondary, fontSize: 11.5, fontWeight: '800' },
  segTextActive: { color: '#080A0B' },
  banner: {
    backgroundColor: AeroColors.orangeMuted,
    borderColor: AeroColors.orangeBorder,
    borderWidth: 1,
    borderRadius: AeroRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  bannerText: { color: AeroColors.orangeLight, fontSize: 12, fontWeight: '700' },
  statsRow: { flexDirection: 'row', gap: 8 },
  sectionTitle: { color: AeroColors.textPrimary, fontSize: 14, fontWeight: '900' },
  muted: { color: AeroColors.textSecondary, fontSize: 12 },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    backgroundColor: AeroColors.secondaryBackground,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    borderRadius: AeroRadius.md,
    color: AeroColors.textPrimary,
    paddingHorizontal: 12,
    minHeight: 42,
    fontSize: 13.5,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: AeroColors.divider,
  },
  itemTitle: { color: AeroColors.textPrimary, fontSize: 13.5, fontWeight: '800' },
  miniAction: {
    backgroundColor: AeroColors.orange,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: AeroRadius.sm,
  },
  miniActionText: { color: '#080A0B', fontSize: 11.5, fontWeight: '900' },
});

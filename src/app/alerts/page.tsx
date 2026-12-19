'use client';

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native-web';
import { SafeAreaView } from '@/components/SafeAreaView';
import { AlertTriangle, Megaphone, Volume2 } from 'lucide-react';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { aeroApi } from '@/services/api';
import { speakPriorityAlert } from '@/services/voiceService';
import { AppHeader, CompactBottomSheet, OrangeButton, SecondaryButton, StatusBadge } from '@/components/aeropack/UiKit';

interface FeedAlertItem {
  id: string;
  tag: string;
  title: string;
  body: string;
  tone: 'red' | 'orange' | 'amber' | 'neutral';
}

export default function AlertsScreen() {
  const {
    token,
    user,
    activeRide,
    announcements,
    markers,
    sosIncidents,
    peloton,
    wsConnected,
    isOfflineFallback,
    refreshRideData,
  } = useAeroPack();

  const [announceSheet, setAnnounceSheet] = useState(false);
  const [hazardSheet, setHazardSheet] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');
  const [hazTitle, setHazTitle] = useState('');
  const [hazCat, setHazCat] = useState<'POTHOLE' | 'DANGEROUS_JUNCTION' | 'SHARP_TURN' | 'ROAD_DAMAGE'>('POTHOLE');
  const [feedback, setFeedback] = useState<string | null>(null);

  const isLeader = user?.role === 'LEADER' || user?.role === 'ADMIN';

  const alertsList = useMemo<FeedAlertItem[]>(() => {
    const items: FeedAlertItem[] = [];

    for (const s of sosIncidents.slice(0, 1)) {
      if (s.status !== 'RESOLVED') {
        items.push({
          id: `sos-${s.id}`,
          tag: 'EMERGENCY SOS',
          title: `${s.rider_name || 'Rider'} needs assistance`,
          body: `Status: ${s.status} · Responder: ${s.responder_name || 'Pending'}`,
          tone: 'red',
        });
      }
    }

    if ((peloton?.fallingBehindRiders ?? 0) > 0) {
      items.push({
        id: 'peloton-split',
        tag: 'GROUP SEPARATION',
        title: `${peloton?.fallingBehindRiders} rider(s) separated from peloton`,
        body: `Max spread ${(Math.round((peloton?.fragmentationSpreadM ?? 0) / 100) / 10).toFixed(1)} km`,
        tone: 'orange',
      });
    }

    for (const m of markers.slice(0, 2)) {
      items.push({
        id: `mk-${m.id}`,
        tag: 'ROAD HAZARD',
        title: m.title,
        body: `${m.category.replace(/_/g, ' ')}${m.distance_from_start_km ? ` · km ${m.distance_from_start_km}` : ''}`,
        tone: m.severity === 'CRITICAL' ? 'red' : 'amber',
      });
    }

    for (const a of announcements.slice(0, 2)) {
      items.push({
        id: `ann-${a.id}`,
        tag: a.category === 'REGROUP' ? 'GROUP MESSAGE' : a.category,
        title: a.title,
        body: a.message,
        tone: a.category === 'EMERGENCY' ? 'red' : 'orange',
      });
    }

    return items.slice(0, 4);
  }, [sosIncidents, peloton, markers, announcements]);

  const submitAnnouncement = async () => {
    if (!token || !activeRide || !annTitle.trim() || !annMsg.trim()) return;
    try {
      await aeroApi.createAnnouncement(token, activeRide.id, {
        category: 'REGROUP',
        priority: 3,
        title: annTitle.trim(),
        message: annMsg.trim(),
        voiceEnabled: true,
      });
      setAnnTitle('');
      setAnnMsg('');
      setAnnounceSheet(false);
      await refreshRideData();
      setFeedback('Announcement broadcast to peloton');
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  const submitHazard = async () => {
    if (!token || !activeRide || !hazTitle.trim()) return;
    const lat = peloton?.leaderLocation?.lat ?? activeRide.start_lat ?? 18.7546;
    const lng = peloton?.leaderLocation?.lng ?? activeRide.start_lng ?? 73.4062;
    try {
      await aeroApi.createMarker(token, activeRide.id, {
        category: hazCat,
        severity: 'CAUTION',
        title: hazTitle.trim(),
        lat,
        lng,
      });
      setHazTitle('');
      setHazardSheet(false);
      await refreshRideData();
      setFeedback('Road hazard published on route');
    } catch (err) {
      setFeedback((err as Error).message);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.container}>
        <AppHeader
          title="ALERTS"
          subtitle={activeRide ? `#${activeRide.ride_code} · Hazards & Comms` : 'No Ride'}
          connected={!isOfflineFallback && wsConnected}
        />

        {feedback ? (
          <View style={styles.feedbackBar}>
            <Text style={styles.feedbackText} numberOfLines={1}>{feedback}</Text>
          </View>
        ) : null}

        {/* Compact Non-Scrolling Alert Cards */}
        <View style={styles.cardsStack}>
          {alertsList.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>All Clear on Route</Text>
              <Text style={styles.emptySub}>No active hazards or separation alerts right now.</Text>
            </View>
          ) : (
            alertsList.map((item) => (
              <View
                key={item.id}
                style={[
                  styles.alertCard,
                  item.tone === 'red' && styles.alertCardCritical,
                  item.tone === 'orange' && styles.alertCardOrange,
                ]}
              >
                <View style={styles.alertTopRow}>
                  <StatusBadge label={item.tag} tone={item.tone} />
                  <Pressable
                    onPress={() =>
                      speakPriorityAlert({
                        id: item.id,
                        text: `${item.tag}. ${item.title}. ${item.body}`,
                        enabled: true,
                        priority: item.tone === 'red' ? 'EMERGENCY' : 'HAZARD',
                      })
                    }
                    style={styles.ttsBtn}
                    accessibilityLabel="Play voice announcement"
                  >
                    <Volume2 size={15} color={AeroColors.orangeBright} />
                    <Text style={styles.ttsText}>Speak</Text>
                  </Pressable>
                </View>

                <Text style={styles.alertTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.alertBody} numberOfLines={2}>
                  {item.body}
                </Text>
              </View>
            ))
          )}
        </View>

        {/* Leader Quick Actions */}
        {isLeader ? (
          <View style={styles.leaderBar}>
            <View style={{ flex: 1 }}>
              <OrangeButton
                title="Announce"
                icon={<Megaphone size={16} color="#080A0B" />}
                onPress={() => setAnnounceSheet(true)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <SecondaryButton
                title="Add Hazard"
                icon={<AlertTriangle size={16} color={AeroColors.warning} />}
                onPress={() => setHazardSheet(true)}
              />
            </View>
          </View>
        ) : null}
      </View>

      {/* Leader Announcement Sheet */}
      <CompactBottomSheet visible={announceSheet} title="Broadcast Announcement" onClose={() => setAnnounceSheet(false)}>
        <View style={{ gap: 10 }}>
          <TextInput
            value={annTitle}
            onChangeText={setAnnTitle}
            placeholder="Headline (e.g. Regroup at Lonavala)"
            placeholderTextColor={AeroColors.textMuted}
            style={styles.input}
          />
          <TextInput
            value={annMsg}
            onChangeText={setAnnMsg}
            placeholder="Message for all cyclists..."
            placeholderTextColor={AeroColors.textMuted}
            multiline
            style={[styles.input, { minHeight: 72 }]}
          />
          <OrangeButton title="Send Voice + Text Alert" onPress={submitAnnouncement} />
        </View>
      </CompactBottomSheet>

      {/* Leader Hazard Sheet */}
      <CompactBottomSheet visible={hazardSheet} title="Add Road Hazard" onClose={() => setHazardSheet(false)}>
        <View style={{ gap: 10 }}>
          <View style={styles.catRow}>
            {(['POTHOLE', 'DANGEROUS_JUNCTION', 'SHARP_TURN', 'ROAD_DAMAGE'] as const).map((c) => (
              <Pressable
                key={c}
                onPress={() => setHazCat(c)}
                style={[styles.catChip, hazCat === c && styles.catChipActive]}
              >
                <Text style={[styles.catText, hazCat === c && styles.catTextActive]}>{c.replace(/_/g, ' ')}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={hazTitle}
            onChangeText={setHazTitle}
            placeholder="Hazard description (e.g. Potholes ahead 2.4 km)"
            placeholderTextColor={AeroColors.textMuted}
            style={styles.input}
          />
          <OrangeButton title="Publish Road Hazard" onPress={submitHazard} />
        </View>
      </CompactBottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AeroColors.background },
  container: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
    justifyContent: 'space-between',
  },
  feedbackBar: {
    backgroundColor: AeroColors.orangeMuted,
    borderColor: AeroColors.orangeBorder,
    borderWidth: 1,
    borderRadius: AeroRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  feedbackText: { color: AeroColors.orangeLight, fontSize: 12, fontWeight: '700' },
  cardsStack: {
    flex: 1,
    gap: 8,
    justifyContent: 'space-evenly',
  },
  emptyCard: {
    flex: 1,
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.md,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptyTitle: { color: AeroColors.textPrimary, fontSize: 16, fontWeight: '800' },
  emptySub: { color: AeroColors.textSecondary, fontSize: 12 },
  alertCard: {
    flex: 1,
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.md,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    paddingHorizontal: 13,
    paddingVertical: 10,
    justifyContent: 'space-between',
  },
  alertCardCritical: {
    borderColor: 'rgba(255,69,69,0.55)',
    backgroundColor: '#1E1113',
  },
  alertCardOrange: {
    borderColor: AeroColors.orangeBorder,
  },
  alertTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ttsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: AeroColors.elevatedCard,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: AeroRadius.pill,
  },
  ttsText: { color: AeroColors.orangeBright, fontSize: 11, fontWeight: '800' },
  alertTitle: {
    color: AeroColors.textPrimary,
    fontSize: 15,
    fontWeight: '900',
  },
  alertBody: {
    color: AeroColors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  leaderBar: {
    flexDirection: 'row',
    gap: 8,
  },
  catRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: AeroRadius.pill,
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
  },
  catChipActive: { backgroundColor: AeroColors.orange, borderColor: AeroColors.orange },
  catText: { color: AeroColors.textSecondary, fontSize: 10.5, fontWeight: '800' },
  catTextActive: { color: '#080A0B' },
  input: {
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    borderRadius: AeroRadius.md,
    color: AeroColors.textPrimary,
    paddingHorizontal: 12,
    minHeight: 44,
    fontSize: 14,
  },
});

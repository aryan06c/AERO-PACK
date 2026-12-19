import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native-web';
import { SafeAreaView } from '@/components/SafeAreaView';
import { Shield, Users } from 'lucide-react';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { AeroCard, OrangeButton, SecondaryButton, StatusBadge } from '@/components/aeropack/UiKit';

const showDemo = process.env.NODE_ENV === 'development';

export function AuthGate() {
  const { login, register, authError } = useAeroPack();
  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [identifier, setIdentifier] = useState(showDemo ? 'leader@aeropack.in' : '');
  const [password, setPassword] = useState(showDemo ? 'AeroPack@2026' : '');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'LEADER' | 'MEMBER'>('MEMBER');
  const [busy, setBusy] = useState(false);
  const [localErr, setLocalErr] = useState<string | null>(null);

  const handleSubmit = async () => {
    setLocalErr(null);
    if (mode === 'LOGIN') {
      if (!identifier.trim() || !password) {
        setLocalErr('Enter email/phone and password');
        return;
      }
      setBusy(true);
      await login(identifier.trim(), password);
      setBusy(false);
      return;
    }

    if (!fullName.trim() || !identifier.trim() || password.length < 6) {
      setLocalErr('Enter full name, email/phone, and password (6+ chars)');
      return;
    }
    setBusy(true);
    await register({
      fullName: fullName.trim(),
      email: identifier.includes('@') ? identifier.trim() : undefined,
      phone: !identifier.includes('@') ? identifier.trim() : undefined,
      password,
      role,
    });
    setBusy(false);
  };

  const quickLogin = async (email: string) => {
    setLocalErr(null);
    setBusy(true);
    await login(email, 'AeroPack@2026');
    setBusy(false);
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.shell}>
        <View style={styles.hero}>
          <StatusBadge label="AEROPACK MOBILE · 20–100+ CYCLISTS" tone="orange" />
          <Text style={styles.brand}>AEROPACK</Text>
          <Text style={styles.tagline}>Ride Together. Stay Connected.</Text>
        </View>

        <AeroCard>
          <View style={styles.tabs}>
            <Pressable onPress={() => setMode('LOGIN')} style={[styles.tab, mode === 'LOGIN' && styles.tabActive]}>
              <Text style={[styles.tabText, mode === 'LOGIN' && styles.tabTextActive]}>Sign In</Text>
            </Pressable>
            <Pressable
              onPress={() => setMode('REGISTER')}
              style={[styles.tab, mode === 'REGISTER' && styles.tabActive]}
            >
              <Text style={[styles.tabText, mode === 'REGISTER' && styles.tabTextActive]}>Register</Text>
            </Pressable>
          </View>

          {mode === 'REGISTER' ? (
            <>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="Full Name"
                placeholderTextColor={AeroColors.textMuted}
                style={styles.input}
              />
              <View style={styles.roleRow}>
                <Pressable
                  onPress={() => setRole('MEMBER')}
                  style={[styles.roleChip, role === 'MEMBER' && styles.roleChipActive]}
                >
                  <Users size={15} color={role === 'MEMBER' ? '#080A0B' : AeroColors.textSecondary} />
                  <Text style={[styles.roleText, role === 'MEMBER' && styles.roleTextActive]}>Ride Member</Text>
                </Pressable>
                <Pressable
                  onPress={() => setRole('LEADER')}
                  style={[styles.roleChip, role === 'LEADER' && styles.roleChipActive]}
                >
                  <Shield size={15} color={role === 'LEADER' ? '#080A0B' : AeroColors.textSecondary} />
                  <Text style={[styles.roleText, role === 'LEADER' && styles.roleTextActive]}>Ride Leader</Text>
                </Pressable>
              </View>
            </>
          ) : null}

          <TextInput
            value={identifier}
            onChangeText={setIdentifier}
            autoCapitalize="none"
            placeholder="Email or mobile (+91...)"
            placeholderTextColor={AeroColors.textMuted}
            style={styles.input}
          />
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Password"
            placeholderTextColor={AeroColors.textMuted}
            style={styles.input}
          />

          {localErr || authError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{localErr || authError}</Text>
            </View>
          ) : null}

          {busy ? (
            <ActivityIndicator color={AeroColors.orange} style={{ paddingVertical: 10 }} />
          ) : (
            <OrangeButton title={mode === 'LOGIN' ? 'Enter Active Ride' : 'Create Rider Account'} onPress={handleSubmit} />
          )}
        </AeroCard>

        {showDemo && <AeroCard>
          <Text style={styles.demoHeading}>Instant Ride #AP-7021 Access</Text>
          <View style={styles.quickRow}>
            <View style={{ flex: 1 }}>
              <OrangeButton title="Leader: Aarav" compact onPress={() => quickLogin('leader@aeropack.in')} />
            </View>
            <View style={{ flex: 1 }}>
              <SecondaryButton title="Member: Rohan" compact onPress={() => quickLogin('rohan@aeropack.in')} />
            </View>
          </View>
        </AeroCard>}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: AeroColors.background,
    justifyContent: 'center',
  },
  shell: {
    flex: 1,
    justifyContent: 'center',
    padding: 18,
    gap: 14,
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
  },
  hero: {
    gap: 6,
  },
  brand: {
    color: AeroColors.textPrimary,
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: 2,
  },
  tagline: {
    color: AeroColors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: AeroColors.secondaryBackground,
    borderRadius: AeroRadius.sm,
    padding: 3,
    gap: 4,
  },
  tab: {
    flex: 1,
    minHeight: 40,
    borderRadius: AeroRadius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: AeroColors.elevatedCard,
  },
  tabText: {
    color: AeroColors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  tabTextActive: {
    color: AeroColors.orangeBright,
    fontWeight: '800',
  },
  input: {
    backgroundColor: AeroColors.secondaryBackground,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    borderRadius: AeroRadius.md,
    color: AeroColors.textPrimary,
    paddingHorizontal: 14,
    minHeight: 46,
    fontSize: 14,
  },
  roleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  roleChip: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: AeroRadius.md,
    backgroundColor: AeroColors.secondaryBackground,
    borderWidth: 1,
    borderColor: AeroColors.divider,
  },
  roleChipActive: {
    backgroundColor: AeroColors.orange,
    borderColor: AeroColors.orange,
  },
  roleText: {
    color: AeroColors.textSecondary,
    fontSize: 13,
    fontWeight: '800',
  },
  roleTextActive: {
    color: '#080A0B',
  },
  errorBox: {
    backgroundColor: AeroColors.dangerMuted,
    borderColor: AeroColors.danger,
    borderWidth: 1,
    borderRadius: AeroRadius.sm,
    padding: 8,
  },
  errorText: {
    color: AeroColors.danger,
    fontSize: 12,
    fontWeight: '700',
  },
  demoHeading: {
    color: AeroColors.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
  },
});

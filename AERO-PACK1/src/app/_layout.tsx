import { DarkTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AeroColors } from '@/constants/aeropack-theme';
import { AeroPackProvider, useAeroPack } from '@/context/AeroPackContext';
import { RideRecordingProvider } from '@/context/RideRecordingContext';
import { AuthGate } from '@/components/aeropack/AuthGate';
import AppTabs from '@/components/app-tabs';

SplashScreen.preventAutoHideAsync();

const AeroDarkTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: AeroColors.background,
    card: AeroColors.secondaryBackground,
    text: AeroColors.textPrimary,
    border: AeroColors.divider,
    primary: AeroColors.orange,
  },
};

function RootShell() {
  const { token, authLoading } = useAeroPack();

  useEffect(() => {
    if (!authLoading) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [authLoading]);

  if (authLoading) {
    return null;
  }

  return (
    <View style={styles.outerBg}>
      <View style={styles.mobileViewport}>
        {!token ? <AuthGate /> : <AppTabs />}
      </View>
    </View>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider value={AeroDarkTheme}>
      <StatusBar style="light" />
      <AeroPackProvider>
        <RideRecordingProvider>
          <RootShell />
        </RideRecordingProvider>
      </AeroPackProvider>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  outerBg: {
    flex: 1,
    backgroundColor: Platform.OS === 'web' ? '#030405' : AeroColors.background,
    alignItems: Platform.OS === 'web' ? 'center' : 'stretch',
  },
  mobileViewport: {
    flex: 1,
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 430 : undefined,
    backgroundColor: AeroColors.background,
    borderLeftWidth: Platform.OS === 'web' ? 1 : 0,
    borderRightWidth: Platform.OS === 'web' ? 1 : 0,
    borderColor: AeroColors.divider,
    overflow: 'hidden',
  },
});
